//! 강사 SQL 테스트.

use baeum_domain::{InstructorInput, NewInstructor, Personal};
use time::OffsetDateTime;
use time::macros::datetime;

use crate::features::instructors::repository::*;
use crate::infra::db::open_temp;

fn now() -> OffsetDateTime {
    datetime!(2026-12-02 01:02:03 UTC)
}

fn new_instructor(name: &str, phone: &str, memo: Option<&str>) -> NewInstructor {
    NewInstructor::parse(InstructorInput { name, phone, memo }).unwrap()
}

#[tokio::test]
async fn saves_updates_and_deletes_instructor() {
    let (_dir, pool) = open_temp().await;

    let id = insert(
        &pool,
        &new_instructor("김강사", "01000009001", Some("요가 담당")),
        now(),
    )
    .await
    .unwrap();
    let saved = get(&pool, id).await.unwrap();
    let updated = update(
        &pool,
        id,
        &new_instructor("박강사", "01000009002", None),
        now(),
    )
    .await
    .unwrap();

    assert_eq!(
        saved,
        Some(InstructorRecord {
            id,
            name: "김강사".to_owned(),
            phone: Personal::new("01000009001".to_owned()),
            memo: Some(Personal::new("요가 담당".to_owned())),
        })
    );
    assert_eq!(
        updated,
        Some(InstructorRecord {
            id,
            name: "박강사".to_owned(),
            phone: Personal::new("01000009002".to_owned()),
            memo: None,
        })
    );
    assert!(delete(&pool, id).await.unwrap());
    assert_eq!(get(&pool, id).await.unwrap(), None);
}

#[tokio::test]
async fn table_refuses_blank_name_phone_and_memo() {
    let (_dir, pool) = open_temp().await;
    let insert_raw = async |name: &str, phone: &str, memo: Option<&str>| {
        sqlx::query(
            "INSERT INTO instructors (name, phone, memo, created_at, updated_at)
             VALUES (?, ?, ?, '', '')",
        )
        .bind(name)
        .bind(phone)
        .bind(memo)
        .execute(&pool)
        .await
    };

    assert!(insert_raw("", "01000009001", None).await.is_err());
    assert!(insert_raw("김강사", "", None).await.is_err());
    assert!(insert_raw("김강사", "01000009001", Some("")).await.is_err());
    assert!(insert_raw("김강사", "01000009001", None).await.is_ok());
}
