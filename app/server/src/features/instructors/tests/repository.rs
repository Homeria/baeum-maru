//! 강사 SQL 테스트.

use baeum_domain::{InstructorInput, NewInstructor};
use time::OffsetDateTime;
use time::macros::datetime;

use crate::features::instructors::repository::*;
use crate::infra::db::open_temp;

fn now() -> OffsetDateTime {
    datetime!(2026-12-02 01:02:03 UTC)
}

fn new_instructor(name: &str, birth_year: Option<i64>) -> NewInstructor {
    NewInstructor::parse(InstructorInput { name, birth_year }, 2026).unwrap()
}

#[tokio::test]
async fn saves_updates_and_deletes_instructor() {
    let (_dir, pool) = open_temp().await;

    let id = insert(&pool, &new_instructor("김강사", Some(1965)), now())
        .await
        .unwrap();
    let updated = update(&pool, id, &new_instructor("김강사", None), now())
        .await
        .unwrap();

    assert_eq!(
        updated,
        Some(InstructorRecord {
            id,
            name: "김강사".to_owned(),
            birth_year: None,
        })
    );
    assert!(delete(&pool, id).await.unwrap());
    assert_eq!(get(&pool, id).await.unwrap(), None);
}

#[tokio::test]
async fn table_refuses_blank_name_and_birth_year_before_1900() {
    let (_dir, pool) = open_temp().await;
    let insert_raw = async |name: &str, birth_year: Option<i64>| {
        sqlx::query(
            "INSERT INTO instructors (name, birth_year, created_at, updated_at)
             VALUES (?, ?, '', '')",
        )
        .bind(name)
        .bind(birth_year)
        .execute(&pool)
        .await
    };

    assert!(insert_raw("", None).await.is_err());
    assert!(insert_raw("김강사", Some(1899)).await.is_err());
    assert!(insert_raw("김강사", Some(1900)).await.is_ok());
}
