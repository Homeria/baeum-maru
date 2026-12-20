//! 공용 메모 요청 처리 테스트.

use axum::http::StatusCode;
use baeum_domain::SharedMemoContent;
use serde_json::{Value, json};
use time::{Duration, OffsetDateTime};

use crate::features::shared_memos::repository::{self, LIFETIME};
use crate::test_support::http::{
    app, app_as, as_new_staff, create, delete, get, json_body, next_change, open_changes, patch,
    post,
};

const URI: &str = "/api/shared-memos";

fn memo(content: &str) -> String {
    json!({ "content": content }).to_string()
}

fn fields(body: &Value) -> Vec<&str> {
    body["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].as_str().unwrap())
        .collect()
}

async fn items(router: axum::Router) -> Vec<Value> {
    let response = get(router, URI).await;
    assert_eq!(response.status(), StatusCode::OK);
    json_body(response).await["items"]
        .as_array()
        .unwrap()
        .clone()
}

#[tokio::test]
async fn creates_and_lists_memo_with_author_and_time() {
    let (_dir, _db, router) = app().await;

    let response = post(
        router.clone(),
        URI,
        &memo("  3층 에어컨 고장\n수리 요청함  "),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let id = json_body(response).await["id"].clone();
    let listed = items(router).await;
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0]["id"], id);
    assert_eq!(listed[0]["authorName"], "시험직원");
    assert_eq!(listed[0]["content"], "3층 에어컨 고장\n수리 요청함");
    assert_eq!(listed[0]["canDelete"], true);
    let created_at = listed[0]["createdAt"].as_str().unwrap();
    assert!(
        created_at.ends_with('Z') && created_at.contains('T'),
        "{created_at}"
    );
}

#[tokio::test]
async fn lists_newest_memo_first() {
    let (_dir, db, router) = app().await;
    let staff_id: i64 = sqlx::query_scalar("SELECT id FROM staff")
        .fetch_one(&db)
        .await
        .unwrap();
    let now = OffsetDateTime::now_utc();
    for (text, ago) in [("가장 오래됨", 3), ("가운데", 2), ("가장 새것", 1)] {
        let content = SharedMemoContent::parse(text).unwrap();
        repository::insert(&db, staff_id, &content, now - Duration::hours(ago))
            .await
            .unwrap();
    }

    let texts: Vec<String> = items(router)
        .await
        .iter()
        .map(|item| item["content"].as_str().unwrap().to_owned())
        .collect();

    assert_eq!(texts, ["가장 새것", "가운데", "가장 오래됨"]);
}

#[tokio::test]
async fn br_n1_admin_staff_and_temp_staff_can_write() {
    for role in ["admin", "staff", "temp_staff"] {
        let (_dir, _db, router) = app_as(role).await;

        let response = post(router, URI, &memo("전달 사항")).await;

        assert_eq!(response.status(), StatusCode::CREATED, "{role}");
    }
}

#[tokio::test]
async fn br_n1_read_only_can_read_but_not_write() {
    let (_dir, db, router) = app().await;
    create(router.clone(), URI, &memo("전달 사항")).await;
    let (read_only, _) = as_new_staff(&db, router, "조회직원", "read_only").await;

    let written = post(read_only.clone(), URI, &memo("쓰기 시도")).await;
    let listed = items(read_only).await;

    assert_eq!(written.status(), StatusCode::FORBIDDEN);
    assert_eq!(json_body(written).await["code"], "NOT_ALLOWED");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0]["canDelete"], false);
}

#[tokio::test]
async fn br_n1_content_is_one_to_500_chars() {
    let (_dir, _db, router) = app().await;

    for bad in ["", "   ", "\n\n", &"가".repeat(501)] {
        let response = post(router.clone(), URI, &memo(bad)).await;

        assert_eq!(
            response.status(),
            StatusCode::UNPROCESSABLE_ENTITY,
            "{bad:?}"
        );
        let body = json_body(response).await;
        assert_eq!(body["code"], "INVALID_INPUT");
        assert_eq!(fields(&body), ["content"]);
    }
    let response = post(router, URI, &memo(&"가".repeat(500))).await;
    assert_eq!(response.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn malformed_body_is_bad_request() {
    let (_dir, _db, router) = app().await;

    let response = post(router, URI, r#"{"text": "x"}"#).await;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn br_n2_owner_and_admin_can_delete_others_cannot() {
    let (_dir, db, admin) = app().await;
    let (writer, _) = as_new_staff(&db, admin.clone(), "쓴직원", "temp_staff").await;
    let (other, _) = as_new_staff(&db, admin.clone(), "다른직원", "staff").await;
    let own = create(writer.clone(), URI, &memo("내가 쓴 것")).await;
    let for_admin = create(writer.clone(), URI, &memo("관리자가 지울 것")).await;
    let for_other = create(writer.clone(), URI, &memo("남이 지우려는 것")).await;

    let by_other = delete(other.clone(), &format!("{URI}/{for_other}")).await;
    let by_owner = delete(writer.clone(), &format!("{URI}/{own}")).await;
    let by_admin = delete(admin.clone(), &format!("{URI}/{for_admin}")).await;

    assert_eq!(by_other.status(), StatusCode::FORBIDDEN);
    assert_eq!(json_body(by_other).await["code"], "NOT_ALLOWED");
    assert_eq!(by_owner.status(), StatusCode::NO_CONTENT);
    assert_eq!(by_admin.status(), StatusCode::NO_CONTENT);
    let left = items(admin).await;
    assert_eq!(left.len(), 1);
    assert_eq!(left[0]["id"], for_other);
}

#[tokio::test]
async fn br_n2_can_delete_flag_follows_viewer() {
    let (_dir, db, admin) = app().await;
    let (writer, _) = as_new_staff(&db, admin.clone(), "쓴직원", "staff").await;
    let (read_only, _) = as_new_staff(&db, admin.clone(), "조회직원", "read_only").await;
    create(writer.clone(), URI, &memo("직원이 쓴 것")).await;
    create(admin.clone(), URI, &memo("관리자가 쓴 것")).await;

    let flags = |viewer: axum::Router| async move {
        items(viewer)
            .await
            .iter()
            .map(|item| {
                (
                    item["content"].as_str().unwrap().to_owned(),
                    item["canDelete"].as_bool().unwrap(),
                )
            })
            .collect::<Vec<_>>()
    };

    assert_eq!(
        flags(admin).await,
        [
            ("관리자가 쓴 것".to_owned(), true),
            ("직원이 쓴 것".to_owned(), true)
        ]
    );
    assert_eq!(
        flags(writer).await,
        [
            ("관리자가 쓴 것".to_owned(), false),
            ("직원이 쓴 것".to_owned(), true)
        ]
    );
    assert_eq!(
        flags(read_only).await,
        [
            ("관리자가 쓴 것".to_owned(), false),
            ("직원이 쓴 것".to_owned(), false)
        ]
    );
}

#[tokio::test]
async fn br_n2_author_who_became_read_only_cannot_delete() {
    let (_dir, db, admin) = app().await;
    let (writer, writer_id) = as_new_staff(&db, admin, "쓴직원", "staff").await;
    let id = create(writer.clone(), URI, &memo("내가 쓴 것")).await;
    sqlx::query("UPDATE staff SET role = 'read_only' WHERE id = ?")
        .bind(writer_id)
        .execute(&db)
        .await
        .unwrap();

    let response = delete(writer, &format!("{URI}/{id}")).await;

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn unknown_memo_is_not_found_before_permission_check() {
    let (_dir, db, admin) = app().await;
    let (read_only, _) = as_new_staff(&db, admin.clone(), "조회직원", "read_only").await;

    for router in [admin, read_only] {
        let response = delete(router, &format!("{URI}/999")).await;

        assert_eq!(response.status(), StatusCode::NOT_FOUND);
        assert_eq!(json_body(response).await["code"], "SHARED_MEMO_NOT_FOUND");
    }
}

#[tokio::test]
async fn memo_cannot_be_edited() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), URI, &memo("원래 글")).await;

    let response = patch(router.clone(), &format!("{URI}/{id}"), &memo("고친 글")).await;

    assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(items(router).await[0]["content"], "원래 글");
}

#[tokio::test]
async fn br_n3_memo_older_than_30_days_is_hidden_and_not_deletable() {
    let (_dir, db, router) = app().await;
    let staff_id: i64 = sqlx::query_scalar("SELECT id FROM staff")
        .fetch_one(&db)
        .await
        .unwrap();
    let content = SharedMemoContent::parse("오래된 메모").unwrap();
    // 요청이 처리되는 사이 시간이 흘러도 경계를 넘도록 1분 더 앞선 시각
    let old = OffsetDateTime::now_utc() - LIFETIME - Duration::minutes(1);
    let id = repository::insert(&db, staff_id, &content, old)
        .await
        .unwrap();
    let recent = SharedMemoContent::parse("최근 메모").unwrap();
    let recent_at = OffsetDateTime::now_utc() - LIFETIME + Duration::minutes(5);
    repository::insert(&db, staff_id, &recent, recent_at)
        .await
        .unwrap();

    let listed = items(router.clone()).await;
    let response = delete(router, &format!("{URI}/{id}")).await;

    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0]["content"], "최근 메모");
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn br_n4_disabled_author_name_is_listed() {
    let (_dir, db, admin) = app().await;
    let (writer, writer_id) = as_new_staff(&db, admin.clone(), "그만둔직원", "staff").await;
    create(writer, URI, &memo("인수인계")).await;
    sqlx::query("UPDATE staff SET disabled = 1 WHERE id = ?")
        .bind(writer_id)
        .execute(&db)
        .await
        .unwrap();

    let listed = items(admin).await;

    assert_eq!(listed[0]["authorName"], "그만둔직원");
}

#[tokio::test]
async fn br_n4_announces_change_by_kind_only() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    let id = create(router.clone(), URI, &memo("알림에 실리면 안 되는 내용")).await;
    let first = next_change(&mut stream).await;
    delete(router, &format!("{URI}/{id}")).await;
    let second = next_change(&mut stream).await;

    assert_eq!(first.as_deref(), Some(r#""shared_memo""#));
    assert_eq!(second.as_deref(), Some(r#""shared_memo""#));
}

#[tokio::test]
async fn refused_write_and_delete_are_not_announced() {
    let (_dir, db, admin) = app().await;
    let (read_only, _) = as_new_staff(&db, admin.clone(), "조회직원", "read_only").await;
    let id = create(admin.clone(), URI, &memo("지켜질 메모")).await;
    let mut stream = open_changes(admin.clone()).await;

    let written = post(read_only.clone(), URI, &memo("쓰기 시도")).await;
    let invalid = post(admin.clone(), URI, &memo("  ")).await;
    let deleted = delete(read_only, &format!("{URI}/{id}")).await;
    // 알림이 하나도 안 왔다는 것은 다음 성공을 보내 보고 확인한다
    create(admin, URI, &memo("성공")).await;

    assert!(!written.status().is_success());
    assert!(!invalid.status().is_success());
    assert!(!deleted.status().is_success());
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""shared_memo""#)
    );
    assert!(next_change(&mut stream).await.is_none());
}

#[tokio::test]
async fn deleted_memo_id_is_never_reused() {
    let (_dir, _db, router) = app().await;
    let old = create(router.clone(), URI, &memo("지울 메모")).await;
    // 확인 창을 열어 둔 화면이 있는 사이에 다른 PC가 지우고 새로 쓴다
    delete(router.clone(), &format!("{URI}/{old}")).await;
    let new = create(router.clone(), URI, &memo("새 메모")).await;

    let stale = delete(router.clone(), &format!("{URI}/{old}")).await;

    assert_ne!(new, old);
    assert_eq!(stale.status(), StatusCode::NOT_FOUND);
    assert_eq!(items(router).await.len(), 1);
}

#[tokio::test]
async fn nul_char_is_invalid_input_not_server_error() {
    let (_dir, _db, router) = app().await;

    for content in ["\u{0}가나", "가\u{0}나", "가나\u{0}"] {
        let response = post(router.clone(), URI, &memo(content)).await;

        assert_eq!(
            response.status(),
            StatusCode::UNPROCESSABLE_ENTITY,
            "{content:?}"
        );
        assert_eq!(fields(&json_body(response).await), ["content"]);
    }
    assert!(items(router).await.is_empty());
}
