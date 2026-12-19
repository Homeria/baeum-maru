//! 공용 메모 지우기 권한 테스트.

use baeum_domain::{Role, SharedMemoContent};
use time::OffsetDateTime;
use time::macros::datetime;

use crate::features::auth::middleware::CurrentStaff;
use crate::features::shared_memos::error::DeleteMemoError;
use crate::features::shared_memos::repository::{self, LIFETIME};
use crate::features::shared_memos::service::*;
use crate::infra::db::open_temp;
use crate::test_support::data::insert_staff;

fn now() -> OffsetDateTime {
    datetime!(2026-12-19 03:04:05 UTC)
}

fn staff(id: i64, role: Role) -> CurrentStaff {
    CurrentStaff { id, role }
}

#[test]
fn br_n2_who_can_delete() {
    // (지우는 직원의 역할, 쓴 사람이 자기인지, 지울 수 있는지)
    let table = [
        (Role::Admin, true, true),
        (Role::Admin, false, true),
        (Role::Staff, true, true),
        (Role::Staff, false, false),
        (Role::TempStaff, true, true),
        (Role::TempStaff, false, false),
        // 쓴 사람이 조회 전용으로 바뀌면 자기 메모도 지우지 못한다
        (Role::ReadOnly, true, false),
        (Role::ReadOnly, false, false),
    ];

    for (role, own, expected) in table {
        let author_id = if own { 1 } else { 2 };
        assert_eq!(
            can_delete(staff(1, role), author_id),
            expected,
            "{role:?} {own}"
        );
    }
}

#[tokio::test]
async fn deletes_own_memo_and_reports_missing_before_forbidden() {
    let (_dir, pool) = open_temp().await;
    let author = insert_staff(&pool, "작성자", "temp_staff", Some("2999-12-31"))
        .await
        .unwrap();
    let other = insert_staff(&pool, "다른직원", "staff", None)
        .await
        .unwrap();
    let content = SharedMemoContent::parse("메모").unwrap();
    let id = repository::insert(&pool, author, &content, now())
        .await
        .unwrap();

    let forbidden = delete(&pool, id, staff(other, Role::Staff), now()).await;
    let missing = delete(&pool, id + 1, staff(other, Role::ReadOnly), now()).await;
    let deleted = delete(&pool, id, staff(author, Role::TempStaff), now()).await;
    let again = delete(&pool, id, staff(author, Role::TempStaff), now()).await;

    assert!(matches!(forbidden, Err(DeleteMemoError::NotAllowed)));
    assert!(matches!(missing, Err(DeleteMemoError::NotFound)));
    assert!(deleted.is_ok());
    assert!(matches!(again, Err(DeleteMemoError::NotFound)));
}

#[tokio::test]
async fn expired_memo_is_not_found_even_for_admin() {
    let (_dir, pool) = open_temp().await;
    let author = insert_staff(&pool, "작성자", "staff", None).await.unwrap();
    let content = SharedMemoContent::parse("오래된 메모").unwrap();
    let id = repository::insert(&pool, author, &content, now() - LIFETIME)
        .await
        .unwrap();

    let result = delete(&pool, id, staff(author, Role::Admin), now()).await;

    assert!(matches!(result, Err(DeleteMemoError::NotFound)));
}
