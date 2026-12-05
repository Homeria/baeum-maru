use super::*;

#[tokio::test]
async fn healthy_db_opens() {
    let dir = tempfile::tempdir().unwrap();

    assert!(open_checked(dir.path()).await.is_ok());
}

#[tokio::test]
async fn garbage_file_is_broken() {
    let dir = tempfile::tempdir().unwrap();
    tokio::fs::write(db::file(dir.path()), "망가진 파일 ".repeat(1000))
        .await
        .unwrap();

    assert_eq!(
        open_checked(dir.path()).await.err(),
        Some(DbProblem::Broken)
    );
}

#[tokio::test]
async fn damaged_pages_are_broken() {
    let dir = tempfile::tempdir().unwrap();
    let pool = db::open(dir.path()).await.unwrap();
    // 쪽이 여러 개가 되도록 채운다
    sqlx::query("CREATE TABLE filler (body TEXT)")
        .execute(&pool)
        .await
        .unwrap();
    for _ in 0..200 {
        sqlx::query("INSERT INTO filler VALUES (?)")
            .bind("더미 ".repeat(200))
            .execute(&pool)
            .await
            .unwrap();
    }
    pool.close().await;
    // 머리(첫 쪽)는 두고 뒤쪽 쪽들을 덮어쓴다
    let file = db::file(dir.path());
    let mut bytes = tokio::fs::read(&file).await.unwrap();
    let len = bytes.len();
    for byte in &mut bytes[len / 2..] {
        *byte = 0xA5;
    }
    tokio::fs::write(&file, bytes).await.unwrap();

    assert_eq!(
        open_checked(dir.path()).await.err(),
        Some(DbProblem::Broken)
    );
}

#[tokio::test]
async fn db_from_newer_app_is_told_apart() {
    let dir = tempfile::tempdir().unwrap();
    let pool = db::open(dir.path()).await.unwrap();
    sqlx::query(
        "INSERT INTO _sqlx_migrations (version, description, installed_on, success, checksum, execution_time)
         VALUES (99991231000000, 'from newer app', '2099-01-01', 1, x'00', 0)",
    )
    .execute(&pool)
    .await
    .unwrap();
    pool.close().await;

    assert_eq!(
        open_checked(dir.path()).await.err(),
        Some(DbProblem::NewerVersion)
    );
}

#[tokio::test]
async fn data_folder_that_is_a_file_is_unavailable() {
    let dir = tempfile::tempdir().unwrap();
    let not_a_folder = dir.path().join("data");
    tokio::fs::write(&not_a_folder, b"file").await.unwrap();

    assert_eq!(
        open_checked(&not_a_folder).await.err(),
        Some(DbProblem::Unavailable)
    );
}
