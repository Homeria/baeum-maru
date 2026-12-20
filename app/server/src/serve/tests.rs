use axum::routing::get;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use super::*;

#[test]
fn br_k18_other_pcs_reach_only_encrypted_port() {
    assert!(HTTP_ADDR.ip().is_loopback());
    assert!(TLS_ADDR.ip().is_unspecified());
}

/// `host`를 `Host` 머리글에 실어 요청하고 응답의 첫 줄을 돌려준다.
async fn status_line(addr: SocketAddr, host: &str) -> String {
    let mut stream = TcpStream::connect(addr).await.unwrap();
    let request = format!("GET / HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();
    response.lines().next().unwrap().to_owned()
}

#[tokio::test]
async fn http_port_refuses_requests_for_other_sites() {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let addr = listener.local_addr().unwrap();
    let app = Router::new().route("/", get(|| async { "ok" }));
    tokio::spawn(serve_http(listener, app));

    let own = status_line(addr, &addr.to_string()).await;
    let other = status_line(addr, "evil.example:47800").await;

    assert!(own.contains("200"), "{own}");
    assert!(other.contains("421"), "{other}");
}

#[tokio::test]
async fn serve_on_answers_on_ports_it_was_given() {
    let (dir, db) = crate::infra::db::open_temp().await;
    let http = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let tls = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let (http_addr, tls_addr) = (http.local_addr().unwrap(), tls.local_addr().unwrap());
    assert_ne!(http_addr.port(), PORT);
    assert_ne!(tls_addr.port(), TLS_PORT);
    let backups = Backups::new(db.clone(), dir.path());
    let host = crate::infra::version::CURRENT.parse().unwrap();
    let server = tokio::spawn(serve_on(host, db, backups, Some(http), Some(tls)));

    let mut stream = TcpStream::connect(http_addr).await.unwrap();
    let request = format!(
        "GET /api/login/staff HTTP/1.1\r\nHost: {http_addr}\r\nx-baeum-version: {}\r\nConnection: close\r\n\r\n",
        crate::infra::version::CURRENT
    );
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();

    assert!(response.starts_with("HTTP/1.1 200"), "{response}");
    // 암호화 포트도 열려 있다
    assert!(TcpStream::connect(tls_addr).await.is_ok());
    server.abort();
}

#[tokio::test]
async fn serve_on_skips_ports_that_were_not_given() {
    let (dir, db) = crate::infra::db::open_temp().await;
    let http = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let http_addr = http.local_addr().unwrap();
    let backups = Backups::new(db.clone(), dir.path());
    let host = crate::infra::version::CURRENT.parse().unwrap();
    let server = tokio::spawn(serve_on(host, db, backups, Some(http), None));

    // 암호화 포트를 주지 않았으니 HTTP만 답한다
    let status = status_line(http_addr, &http_addr.to_string()).await;

    assert!(status.contains("404") || status.contains("409"), "{status}");
    server.abort();
}

mod purge_memos {
    use baeum_domain::SharedMemoContent;
    use time::Duration;
    use time::macros::datetime;

    use super::*;
    use crate::features::shared_memos::repository::{self as memos, LIFETIME};
    use crate::infra::db::open_temp;
    use crate::test_support::data::insert_staff;

    fn now() -> OffsetDateTime {
        datetime!(2026-12-19 03:04:05 UTC)
    }

    /// 쓴 지 31일 된 메모 하나와 하루 된 메모 하나를 넣고 남은 개수를 돌려주는 준비물.
    async fn with_old_and_new() -> (tempfile::TempDir, SqlitePool) {
        let (dir, pool) = open_temp().await;
        let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
        let content = SharedMemoContent::parse("메모").unwrap();
        memos::insert(&pool, staff_id, &content, now() - Duration::days(31))
            .await
            .unwrap();
        memos::insert(&pool, staff_id, &content, now() - Duration::days(1))
            .await
            .unwrap();
        (dir, pool)
    }

    async fn count(pool: &SqlitePool) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM shared_memos")
            .fetch_one(pool)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn br_n3_host_deletes_only_memos_older_than_30_days() {
        let (dir, pool) = with_old_and_new().await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();

        let deleted = purge_memos_once(&pool, dir.path(), &ChangeNotices::new(), now()).await;

        assert_eq!(deleted, 1);
        assert_eq!(count(&pool).await, 1);
    }

    #[tokio::test]
    async fn br_n3_memo_is_deleted_exactly_at_30_days() {
        let (dir, pool) = open_temp().await;
        let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
        let content = SharedMemoContent::parse("메모").unwrap();
        let almost = Duration::milliseconds(1);
        memos::insert(&pool, staff_id, &content, now() - LIFETIME)
            .await
            .unwrap();
        memos::insert(&pool, staff_id, &content, now() - LIFETIME + almost)
            .await
            .unwrap();
        run_mode::save(dir.path(), RunMode::Host).unwrap();

        let deleted = purge_memos_once(&pool, dir.path(), &ChangeNotices::new(), now()).await;

        assert_eq!((deleted, count(&pool).await), (1, 1));
    }

    #[tokio::test]
    async fn br_h1_does_not_touch_db_while_handing_over_or_handed_over() {
        for mode in [RunMode::HandingOver, RunMode::HandedOver, RunMode::Remote] {
            let (dir, pool) = with_old_and_new().await;
            run_mode::save(dir.path(), mode).unwrap();

            let deleted = purge_memos_once(&pool, dir.path(), &ChangeNotices::new(), now()).await;

            assert_eq!((deleted, count(&pool).await), (0, 2), "{mode:?}");
        }
    }

    #[tokio::test]
    async fn deletes_again_when_handover_is_cancelled() {
        let (dir, pool) = with_old_and_new().await;
        run_mode::save(dir.path(), RunMode::HandingOver).unwrap();
        purge_memos_once(&pool, dir.path(), &ChangeNotices::new(), now()).await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();

        let deleted = purge_memos_once(&pool, dir.path(), &ChangeNotices::new(), now()).await;

        assert_eq!(deleted, 1);
    }

    #[tokio::test]
    async fn failure_is_logged_and_returns_zero() {
        let (dir, pool) = with_old_and_new().await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();
        pool.close().await;

        let deleted = purge_memos_once(&pool, dir.path(), &ChangeNotices::new(), now()).await;

        assert_eq!(deleted, 0);
    }

    #[tokio::test]
    async fn br_n3_purge_announces_change_only_when_something_was_deleted() {
        let (dir, pool) = with_old_and_new().await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();
        let notices = ChangeNotices::new();
        let mut receiver = notices.subscribe();

        purge_memos_once(&pool, dir.path(), &notices, now()).await;
        purge_memos_once(&pool, dir.path(), &notices, now()).await;

        assert_eq!(receiver.try_recv().unwrap(), ChangeKind::SharedMemo);
        assert!(receiver.try_recv().is_err());
    }

    #[tokio::test]
    async fn br_h1_purge_while_handing_over_announces_nothing() {
        let (dir, pool) = with_old_and_new().await;
        run_mode::save(dir.path(), RunMode::HandingOver).unwrap();
        let notices = ChangeNotices::new();
        let mut receiver = notices.subscribe();

        purge_memos_once(&pool, dir.path(), &notices, now()).await;

        assert!(receiver.try_recv().is_err());
    }
    fn wal_has(dir: &Path, needle: &str) -> bool {
        std::fs::read(dir.join("baeum-maru.db-wal")).is_ok_and(|bytes| {
            bytes
                .windows(needle.len())
                .any(|window| window == needle.as_bytes())
        })
    }

    /// 더미 메모를 쓰고 지워, 처음 쓴 때의 쪽 사본이 WAL에 남은 상태를 만든다.
    async fn with_deleted_text_in_wal(marker: &str) -> (tempfile::TempDir, SqlitePool) {
        let (dir, pool) = open_temp().await;
        let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
        let content = SharedMemoContent::parse(marker).unwrap();
        memos::insert(&pool, staff_id, &content, now())
            .await
            .unwrap();
        sqlx::query("DELETE FROM shared_memos")
            .execute(&pool)
            .await
            .unwrap();
        assert!(wal_has(dir.path(), marker), "처음 상태");
        (dir, pool)
    }

    #[tokio::test]
    async fn host_empties_wal_of_deleted_text() {
        let marker = "더미정리마커";
        let (dir, _pool) = with_deleted_text_in_wal(marker).await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();

        merge_wal_once(dir.path()).await;

        assert!(!wal_has(dir.path(), marker));
    }

    #[tokio::test]
    async fn br_h1_does_not_merge_wal_unless_host() {
        for mode in [RunMode::HandingOver, RunMode::HandedOver, RunMode::Remote] {
            let marker = "더미정리마커";
            let (dir, _pool) = with_deleted_text_in_wal(marker).await;
            run_mode::save(dir.path(), mode).unwrap();

            merge_wal_once(dir.path()).await;

            assert!(wal_has(dir.path(), marker), "{mode:?}");
        }
    }
    #[tokio::test]
    async fn shutdown_makes_exit_backup_then_empties_wal() {
        let marker = "더미종료마커";
        let (dir, pool) = with_deleted_text_in_wal(marker).await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();
        let backups = Backups::new(pool.clone(), dir.path());

        shutdown(&backups, now()).await;

        assert!(!wal_has(dir.path(), marker), "WAL에 남음");
        let kinds: Vec<BackupKind> = backups
            .list()
            .await
            .unwrap()
            .into_iter()
            .map(|backup| backup.name.kind)
            .collect();
        assert_eq!(kinds, [BackupKind::Exit]);
    }

    #[tokio::test]
    async fn shutdown_does_not_wait_long_for_open_readers() {
        let (dir, pool) = with_deleted_text_in_wal("더미종료마커").await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();
        let backups = Backups::new(pool.clone(), dir.path());
        // 읽는 트랜잭션이 열린 채 쓰기가 더 들어와 합치기가 끝까지 갈 수 없다
        let mut reader = pool.begin().await.unwrap();
        sqlx::query("SELECT count(*) FROM shared_memos")
            .fetch_one(&mut *reader)
            .await
            .unwrap();
        sqlx::query("INSERT INTO shared_memos (staff_id, content, created_at) SELECT id, 'x', 'x' FROM staff")
            .execute(&pool)
            .await
            .unwrap();

        let started = std::time::Instant::now();
        shutdown(&backups, now()).await;

        assert!(started.elapsed() < std::time::Duration::from_secs(3));
        reader.rollback().await.unwrap();
    }

    #[tokio::test]
    async fn purge_loop_empties_wal_when_it_starts() {
        let marker = "더미반복마커";
        let (dir, pool) = with_deleted_text_in_wal(marker).await;
        run_mode::save(dir.path(), RunMode::Host).unwrap();
        let data_dir = dir.path().to_owned();
        let task = tokio::spawn(async move {
            purge_memos_forever(&pool, &data_dir, &ChangeNotices::new()).await;
        });

        // 첫 차례는 바로 온다. 끝나지 않는 반복이라 지켜보다가 끈다
        let mut emptied = false;
        for _ in 0..100 {
            if !wal_has(dir.path(), marker) {
                emptied = true;
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        task.abort();

        assert!(emptied, "반복이 WAL을 비우지 않음");
    }
}
