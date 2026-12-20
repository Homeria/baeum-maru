//! 서버 띄우기: 포트를 열고, 요청 보낸 PC의 주소를 붙여 [`crate::router`]로 넘긴다.
//!
//! 포트를 여는 곳은 여기 하나다. 요청 보낸 PC의 주소(호스트 자신인지 확인, BR-L6)도 여기서 붙인다.

mod tls;

use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::Path;
use std::time::Duration;

use axum::serve::ListenerExt;
use axum::{Router, middleware};
use sqlx::SqlitePool;
use time::OffsetDateTime;
use tokio::net::TcpListener;
use tokio::time::{MissedTickBehavior, interval};

use self::tls::TlsListener;
use crate::features::backups::service::Backups;
use crate::features::handover::service::run_mode::{self, RunMode};
use crate::features::shared_memos::repository as shared_memos;
use crate::http::changes::{ChangeKind, ChangeNotices};
use crate::http::local_site::require_local_site;
use crate::infra::backup_file::name::BackupKind;
use crate::infra::db::{self, WalMerge};
use crate::infra::host_certificate::{self, HostCertificate};
use crate::infra::version::Version;
use crate::router::{AppState, router};

/// 이 PC의 화면이 붙는 HTTP 포트(ADR 0029).
pub const PORT: u16 = 47800;

/// 다른 PC가 암호화해서(TLS) 붙는 포트(ADR 0029).
pub const TLS_PORT: u16 = 47801;

/// 암호화하지 않은 요청은 이 PC의 것만 받는다(BR-K18).
const HTTP_ADDR: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), PORT);

/// 암호화한 요청은 같은 네트워크의 다른 PC에서도 받는다(ADR 0001).
///
/// 같은 Wi-Fi의 누구든 요청할 수 있으므로, 승인한 기기가 아니면 승인 요청과 버전 확인 말고는
/// 받지 않는다(BR-K14, [`crate::features::auth::middleware::require_device`]).
const TLS_ADDR: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), TLS_PORT);

/// 쓴 지 30일이 지난 공용 메모를 지우는 간격(BR-N3). 읽을 때 이미 걸러서 보이지 않으니 서두르지 않는다.
const MEMO_PURGE_EVERY: Duration = Duration::from_secs(10 * 60);

/// 서버를 띄워 끝날 때까지 돈다. 포트를 열지 못하면 로그만 남긴다.
///
/// 포트를 여는 곳은 여기 하나다. 연 포트를 [`serve_on`]에 넘겨 나머지를 맡긴다.
pub async fn serve(host: Version, db: SqlitePool, backups: Backups) {
    let http = bind(HTTP_ADDR)
        .await
        .inspect_err(|error| tracing::error!(%error, "서버를 시작하지 못했습니다 (포트 {PORT})"))
        .ok();
    let tls = bind(TLS_ADDR).await.inspect_err(|error| {
        tracing::error!(%error, "다른 PC의 접속을 받지 못합니다 (포트 {TLS_PORT})");
    });
    serve_on(host, db, backups, http, tls.ok()).await;
}

async fn bind(addr: SocketAddr) -> io::Result<TcpListener> {
    TcpListener::bind(addr).await
}

/// 이미 열린 포트로 서버를 띄워 끝날 때까지 돈다. `None`인 쪽은 받지 않는다.
///
/// - `http`: 이 PC의 화면만 붙는 포트(BR-K18)
/// - `tls`: 다른 PC가 암호화해서 붙는 포트(ADR 0029)
///
/// 30일 지난 공용 메모 지우기도 서버와 함께 돈다. 서버가 뜨는 때는 이 PC가 호스트로 켜진 때뿐이다.
/// 포트를 열린 채로 받으므로, 부르는 쪽이 포트 0으로 열어 실제 포트를 알아낼 수 있다.
pub async fn serve_on(
    host: Version,
    db: SqlitePool,
    backups: Backups,
    http: Option<TcpListener>,
    tls: Option<TcpListener>,
) {
    let data_dir = backups.data_dir().to_owned();
    // 두 포트가 같은 변경 알림을 쓰도록 라우터는 하나만 만든다
    let state = AppState::new(host, db.clone(), backups);
    let notices = state.changes();
    let app = router(state);
    let http = async {
        if let Some(listener) = http
            && let Err(error) = serve_local(listener, app.clone()).await
        {
            tracing::error!(%error, "서버가 멈췄습니다");
        }
    };
    let tls = async {
        if let Some(listener) = tls
            && let Err(error) = serve_encrypted(&db, listener, app.clone()).await
        {
            tracing::error!(%error, "다른 PC의 접속을 받지 못합니다");
        }
    };
    tokio::join!(http, tls, purge_memos_forever(&db, &data_dir, &notices));
}

/// 앱을 끌 때 부른다. 종료 백업을 만든 뒤 WAL을 비워, 방금 지운 글의 옛 사본이 `-wal` 파일에 남지 않게 한다(#222).
///
/// 앱은 이벤트 루프가 끝나면 풀을 닫지 않고 바로 끝나서 SQLite가 마지막 연결을 닫을 때 하는 WAL 정리가 일어나지 않는다.
/// 읽는 연결과 겹쳐도 [`db::merge_wal`]이 짧게 기다리고 포기하므로 끄는 것을 오래 막지 않는다.
pub async fn shutdown(backups: &Backups, now: OffsetDateTime) {
    backups.make(BackupKind::Exit, now).await;
    merge_wal_once(backups.data_dir()).await;
}

/// 켤 때 한 번, 그 뒤 [`MEMO_PURGE_EVERY`]마다 30일 지난 공용 메모를 지우고 WAL을 비운다. 끝나지 않는다.
async fn purge_memos_forever(db: &SqlitePool, data_dir: &Path, notices: &ChangeNotices) {
    let mut ticks = interval(MEMO_PURGE_EVERY);
    // 절전에서 깨어났을 때 밀린 만큼 몰아서 하지 않는다
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        // 첫 tick은 바로 온다: 켤 때 지우기
        ticks.tick().await;
        purge_memos_once(db, data_dir, notices, OffsetDateTime::now_utc()).await;
        // 지운 글의 옛 쪽 사본이 WAL에 오래 남지 않게 한다(#222)
        merge_wal_once(data_dir).await;
    }
}

/// WAL을 본 파일에 합치고 비운다. 이 PC가 호스트로 켜져 있을 때만 한다([`purge_memos_once`]와 같다).
/// 읽는 연결과 겹쳐 다 못 하면 다음 차례에 다시 한다. 실패하면 로그만 남긴다.
async fn merge_wal_once(data_dir: &Path) {
    if run_mode::resolve(data_dir) != Some(RunMode::Host) {
        return;
    }
    match db::merge_wal(data_dir).await {
        Ok(WalMerge::Done) => {}
        Ok(WalMerge::Busy) => tracing::debug!("읽는 중이라 WAL을 다음 차례에 비웁니다"),
        Err(error) => tracing::warn!(%error, "WAL을 비우지 못했습니다"),
    }
}

/// 쓴 지 30일이 지난 공용 메모를 한 번 지우고 지운 개수를 돌려준다. 하나라도 지웠으면 다른 PC의
/// 화면에 변경 알림을 보낸다. 실패하면 로그만 남기고 0.
///
/// 이 PC가 호스트로 켜져 있을 때만 DB를 고친다. 호스트 넘기기를 시작한 뒤 다시 켜기 전
/// (BR-H1)에도 서버는 아직 떠 있어서, 실행 모드를 매번 다시 읽어 넘기는 중이면 건드리지 않는다.
/// 로그에는 개수만 남기고 메모 내용은 남기지 않는다.
async fn purge_memos_once(
    db: &SqlitePool,
    data_dir: &Path,
    notices: &ChangeNotices,
    now: OffsetDateTime,
) -> u64 {
    if run_mode::resolve(data_dir) != Some(RunMode::Host) {
        return 0;
    }
    match shared_memos::delete_expired(db, now).await {
        Ok(deleted) => {
            if deleted > 0 {
                tracing::info!(deleted, "30일 지난 공용 메모를 지웠습니다");
                notices.send(ChangeKind::SharedMemo);
            }
            deleted
        }
        Err(error) => {
            // 다음 차례에 다시 한다
            tracing::warn!(%error, "30일 지난 공용 메모를 지우지 못했습니다");
            0
        }
    }
}

async fn serve_local(listener: TcpListener, app: Router) -> io::Result<()> {
    tracing::info!(addr = %listener.local_addr()?, version = crate::infra::version::CURRENT, "서버 시작");
    serve_http(listener, app).await
}

/// `listener`로 이 PC의 화면이 보낸 요청만 받아 `app`으로 넘긴다.
async fn serve_http(listener: TcpListener, app: Router) -> io::Result<()> {
    let app = app.layer(middleware::from_fn(require_local_site));
    // 처리 함수가 요청을 보낸 PC의 주소를 알게 한다 (BR-L6, auth::middleware::Client)
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}

async fn serve_encrypted(db: &SqlitePool, listener: TcpListener, app: Router) -> io::Result<()> {
    let certificate = host_certificate::load_or_create(db, OffsetDateTime::now_utc())
        .await
        .map_err(io::Error::other)?;
    tracing::info!(addr = %listener.local_addr()?, "암호화 포트 열림");
    serve_tls(listener, certificate, app).await
}

/// `tcp`로 암호화된 연결만 받아 `app`으로 넘긴다.
async fn serve_tls(tcp: TcpListener, certificate: HostCertificate, app: Router) -> io::Result<()> {
    // 작은 응답을 모으지 않고 바로 보낸다. axum은 tap_io를 거친 리스너에서만 상대 주소를 꺼내 준다
    let listener = TlsListener::new(tcp, certificate)?.tap_io(|stream| {
        if let Err(error) = stream.get_ref().0.set_nodelay(true) {
            tracing::debug!(%error, "바로 보내기를 켜지 못했습니다");
        }
    });
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}

#[cfg(test)]
mod tests;
