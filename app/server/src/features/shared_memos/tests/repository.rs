//! 공용 메모 SQL 테스트.

use baeum_domain::SharedMemoContent;
use time::macros::datetime;
use time::{Duration, OffsetDateTime};

use crate::features::shared_memos::repository::*;
use crate::infra::db::open_temp;
use crate::test_support::data::insert_staff;

fn now() -> OffsetDateTime {
    datetime!(2026-12-19 03:04:05 UTC)
}

fn content(text: &str) -> SharedMemoContent {
    SharedMemoContent::parse(text).unwrap()
}

#[tokio::test]
async fn saves_lists_and_deletes_memo() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();

    let id = insert(&pool, staff_id, &content(" 3층 에어컨 고장 "), now())
        .await
        .unwrap();
    let listed = list(&pool, now()).await.unwrap();

    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, id);
    assert_eq!(listed[0].author_id, staff_id);
    assert_eq!(listed[0].author_name, "작성자");
    assert_eq!(listed[0].content.expose(), "3층 에어컨 고장");
    assert_eq!(listed[0].created_at, "2026-12-19T03:04:05.000Z");

    let mut conn = pool.acquire().await.unwrap();
    assert_eq!(
        author_of(&mut conn, id, now()).await.unwrap(),
        Some(staff_id)
    );
    assert!(delete(&mut conn, id).await.unwrap());
    assert!(!delete(&mut conn, id).await.unwrap());
    assert!(list(&pool, now()).await.unwrap().is_empty());
}

#[tokio::test]
async fn lists_newest_first_and_larger_id_first_on_tie() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
    let old = insert(
        &pool,
        staff_id,
        &content("오래된"),
        now() - Duration::hours(2),
    )
    .await
    .unwrap();
    let first = insert(&pool, staff_id, &content("같은 시각 먼저"), now())
        .await
        .unwrap();
    let second = insert(&pool, staff_id, &content("같은 시각 나중"), now())
        .await
        .unwrap();

    let ids: Vec<i64> = list(&pool, now())
        .await
        .unwrap()
        .iter()
        .map(|memo| memo.id)
        .collect();

    assert_eq!(ids, [second, first, old]);
}

#[tokio::test]
async fn br_n3_memo_is_visible_until_exactly_30_days() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
    let millisecond = Duration::milliseconds(1);
    let just_inside = insert(
        &pool,
        staff_id,
        &content("안쪽"),
        now() - LIFETIME + millisecond,
    )
    .await
    .unwrap();
    let exactly = insert(&pool, staff_id, &content("딱 30일"), now() - LIFETIME)
        .await
        .unwrap();

    let ids: Vec<i64> = list(&pool, now())
        .await
        .unwrap()
        .iter()
        .map(|memo| memo.id)
        .collect();
    let mut conn = pool.acquire().await.unwrap();

    assert_eq!(ids, [just_inside]);
    assert_eq!(
        author_of(&mut conn, just_inside, now()).await.unwrap(),
        Some(staff_id)
    );
    assert_eq!(author_of(&mut conn, exactly, now()).await.unwrap(), None);
}

#[tokio::test]
async fn br_n4_disabled_staff_name_is_still_listed() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "그만둔직원", "staff", None)
        .await
        .unwrap();
    insert(&pool, staff_id, &content("인수인계"), now())
        .await
        .unwrap();
    sqlx::query("UPDATE staff SET disabled = 1 WHERE id = ?")
        .bind(staff_id)
        .execute(&pool)
        .await
        .unwrap();

    let listed = list(&pool, now()).await.unwrap();

    assert_eq!(listed[0].author_name, "그만둔직원");
}

#[tokio::test]
async fn database_rejects_empty_and_too_long_content() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();

    for text in [String::new(), "가".repeat(501)] {
        let result = sqlx::query(
            "INSERT INTO shared_memos (staff_id, content, created_at) VALUES (?, ?, ?)",
        )
        .bind(staff_id)
        .bind(&text)
        .bind("2026-12-19T00:00:00.000Z")
        .execute(&pool)
        .await;
        assert!(result.is_err(), "{} chars", text.chars().count());
    }
    let ok = "가".repeat(500);
    sqlx::query("INSERT INTO shared_memos (staff_id, content, created_at) VALUES (?, ?, ?)")
        .bind(staff_id)
        .bind(&ok)
        .bind("2026-12-19T00:00:00.000Z")
        .execute(&pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn br_n4_record_debug_hides_content() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
    insert(&pool, staff_id, &content("가짜내용입니다"), now())
        .await
        .unwrap();

    let listed = list(&pool, now()).await.unwrap();

    assert!(!format!("{listed:?}").contains("가짜내용입니다"));
}
