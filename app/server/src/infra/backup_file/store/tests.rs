use sqlx::sqlite::SqliteConnectOptions;
use time::Duration;
use time::macros::datetime;

use super::*;
use crate::infra::db::open_temp;
use crate::test_support::data::insert_member;

const AT: PrimitiveDateTime = datetime!(2026-11-23 09:00);

#[tokio::test]
async fn creates_a_readable_copy_of_the_db() {
    let (dir, pool) = open_temp().await;
    insert_member(&pool, "00001").await.unwrap();
    let backups = dir.path().join("backups");

    let name = create(&pool, &backups, BackupKind::Manual, AT)
        .await
        .unwrap();

    let copy = SqlitePool::connect_with(
        SqliteConnectOptions::new().filename(backups.join(name.to_string())),
    )
    .await
    .unwrap();
    let members: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM members")
        .fetch_one(&copy)
        .await
        .unwrap();
    assert_eq!(members, 1);
    let listed = list(&backups).await.unwrap();
    assert_eq!(listed.len(), 1);
    assert!(listed[0].size > 0);
}

#[tokio::test]
async fn same_second_same_kind_is_made_once() {
    let (dir, pool) = open_temp().await;
    let backups = dir.path().join("backups");

    create(&pool, &backups, BackupKind::Exit, AT).await.unwrap();
    create(&pool, &backups, BackupKind::Exit, AT).await.unwrap();

    assert_eq!(list(&backups).await.unwrap().len(), 1);
}

#[tokio::test]
async fn removes_backups_beyond_the_limit_and_ignores_other_files() {
    let (dir, pool) = open_temp().await;
    let backups = dir.path().join("backups");
    tokio::fs::create_dir_all(&backups).await.unwrap();
    // 그때그때 백업 20개가 이미 있다
    for day in 0..20 {
        let old = BackupName {
            taken_at: datetime!(2026-01-01 09:00) + Duration::days(day),
            kind: BackupKind::Exit,
        };
        tokio::fs::write(backups.join(old.to_string()), b"old")
            .await
            .unwrap();
    }
    tokio::fs::write(backups.join("메모.txt"), b"memo")
        .await
        .unwrap();

    create(&pool, &backups, BackupKind::Manual, AT)
        .await
        .unwrap();

    let listed = list(&backups).await.unwrap();
    assert_eq!(listed.len(), 20);
    assert_eq!(listed[0].name.kind, BackupKind::Manual);
    assert!(
        listed
            .iter()
            .all(|backup| backup.name.taken_at != datetime!(2026-01-01 09:00))
    );
    assert!(
        tokio::fs::try_exists(backups.join("메모.txt"))
            .await
            .unwrap()
    );
}

#[tokio::test]
async fn copies_to_second_location_without_leaving_part_files() {
    let (dir, pool) = open_temp().await;
    let backups = dir.path().join("backups");
    let second = dir.path().join("외장 디스크").join("배움마루");
    let name = create(&pool, &backups, BackupKind::Daily, AT)
        .await
        .unwrap();

    copy_to(&backups.join(name.to_string()), name, &second)
        .await
        .unwrap();

    let mut files = Vec::new();
    let mut entries = tokio::fs::read_dir(&second).await.unwrap();
    while let Some(entry) = entries.next_entry().await.unwrap() {
        files.push(entry.file_name().into_string().unwrap());
    }
    assert_eq!(files, [name.to_string()]);
}

#[tokio::test]
async fn missing_folder_lists_nothing() {
    let dir = tempfile::tempdir().unwrap();

    assert!(list(&dir.path().join("없음")).await.unwrap().is_empty());
}
