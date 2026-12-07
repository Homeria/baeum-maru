//! 기관 이름 테스트.

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::test_support::http::{
    app, app_as, app_without_staff, get, json_body, next_change, open_changes, patch,
};

async fn rename(router: Router, name: &str) -> (StatusCode, Value) {
    let body = json!({ "organizationName": name }).to_string();
    let response = patch(router, "/api/organization", &body).await;
    (response.status(), json_body(response).await)
}

async fn shown_name(router: Router) -> Value {
    json_body(get(router, "/api/setup").await).await["organizationName"].clone()
}

#[tokio::test]
async fn br_o1_admin_sets_and_changes_name() {
    let (_dir, _db, router) = app().await;
    assert_eq!(shown_name(router.clone()).await, Value::Null);

    let (first, body) = rename(router.clone(), " 배움 문화센터 ").await;
    assert_eq!(first, StatusCode::OK);
    assert_eq!(body, json!({ "organizationName": "배움 문화센터" }));
    assert_eq!(shown_name(router.clone()).await, "배움 문화센터");

    let (second, _) = rename(router.clone(), "마루 복지관").await;
    assert_eq!(second, StatusCode::OK);
    assert_eq!(shown_name(router).await, "마루 복지관");
}

#[tokio::test]
async fn br_o1_other_roles_cannot_change_name() {
    for role in ["staff", "temp_staff", "read_only"] {
        let (_dir, _db, router) = app_as(role).await;

        let (status, body) = rename(router.clone(), "마루 복지관").await;

        assert_eq!(status, StatusCode::FORBIDDEN, "{role}");
        assert_eq!(body["code"], "NOT_ALLOWED", "{role}");
        assert_eq!(shown_name(router).await, Value::Null, "{role}");
    }
}

#[tokio::test]
async fn br_o1_rejects_blank_and_too_long_name() {
    let (_dir, _db, router) = app().await;

    for name in ["  ".to_owned(), "가".repeat(41)] {
        let (status, body) = rename(router.clone(), &name).await;

        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(body["code"], "INVALID_INPUT");
        assert_eq!(body["fields"][0]["field"], "organizationName");
    }
    assert_eq!(shown_name(router).await, Value::Null);
}

#[tokio::test]
async fn br_o2_name_is_shown_before_login_but_not_changed() {
    let (_dir, db, router) = app_without_staff().await;
    sqlx::query("INSERT INTO organization (id, name, updated_at) VALUES (1, '배움 문화센터', '')")
        .execute(&db)
        .await
        .unwrap();

    let (status, _) = rename(router.clone(), "마루 복지관").await;

    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(shown_name(router).await, "배움 문화센터");
}

#[tokio::test]
async fn changing_name_sends_notice() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    // 저장하지 못하면 알리지 않는다
    rename(router.clone(), "  ").await;
    rename(router, "마루 복지관").await;

    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""organization""#)
    );
    assert_eq!(next_change(&mut stream).await, None);
}
