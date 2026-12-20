//! 강사 요청 처리 테스트.

use axum::http::{StatusCode, header};
use serde_json::{Value, json};

use crate::test_support::http::{
    app, app_as, create, delete, get, json_body, next_change, open_changes, patch, post,
};

const URI: &str = "/api/instructors";

fn instructor(name: &str, phone: &str, memo: Option<&str>) -> String {
    json!({ "name": name, "phone": phone, "memo": memo }).to_string()
}

/// 휴대전화만 다른 강사.
fn named(name: &str) -> String {
    instructor(name, "010-0000-9001", None)
}

fn fields(body: &Value) -> Vec<&str> {
    body["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn creates_and_lists_instructor() {
    let (_dir, _db, router) = app().await;

    let response = post(
        router.clone(),
        URI,
        &instructor(" 김강사 ", "010-0000-9001", Some(" 요가 담당 ")),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let location = response.headers()[header::LOCATION]
        .to_str()
        .unwrap()
        .to_owned();
    let id = json_body(response).await["id"].clone();
    assert_eq!(location, format!("{URI}/{id}"));
    assert_eq!(
        json_body(get(router, URI).await).await,
        json!({ "items": [{
            "id": id,
            "name": "김강사",
            "phone": "01000009001",
            "memo": "요가 담당",
        }] })
    );
}

#[tokio::test]
async fn br_i1_same_name_is_allowed_and_listed_by_name_then_id() {
    let (_dir, _db, router) = app().await;
    let first = create(
        router.clone(),
        URI,
        &instructor("김강사", "01000009001", None),
    )
    .await;
    let second = create(
        router.clone(),
        URI,
        &instructor("김강사", "01000009002", None),
    )
    .await;
    let other = create(router.clone(), URI, &named("가강사")).await;

    let list = json_body(get(router, URI).await).await;

    let ids: Vec<&Value> = list["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| &item["id"])
        .collect();
    assert_eq!(ids, [&json!(other), &json!(first), &json!(second)]);
}

#[tokio::test]
async fn br_i1_invalid_input_returns_every_field() {
    let (_dir, _db, router) = app().await;
    let long_memo = "가".repeat(201);

    let response = post(router, URI, &instructor(" ", "1234", Some(&long_memo))).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        fields(&json_body(response).await),
        ["name", "phone", "memo"]
    );
}

#[tokio::test]
async fn br_i1_phone_is_required() {
    let (_dir, _db, router) = app().await;

    let blank = post(router.clone(), URI, &instructor("김강사", "", None)).await;
    let missing = post(router, URI, &json!({ "name": "김강사" }).to_string()).await;

    assert_eq!(blank.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(fields(&json_body(blank).await), ["phone"]);
    // 칸을 빼면 JSON 모양이 틀린 것으로 본다
    assert_eq!(missing.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn blank_memo_is_saved_as_none() {
    let (_dir, _db, router) = app().await;
    let id = create(
        router.clone(),
        URI,
        &instructor("김강사", "01000009001", Some("  ")),
    )
    .await;

    let body = json_body(get(router, &format!("{URI}/{id}")).await).await;

    assert_eq!(body["memo"], Value::Null);
}

#[tokio::test]
async fn gets_and_updates_instructor() {
    let (_dir, _db, router) = app().await;
    let id = create(
        router.clone(),
        URI,
        &instructor("김강사", "01000009001", Some("요가 담당")),
    )
    .await;
    let uri = format!("{URI}/{id}");

    let response = patch(
        router.clone(),
        &uri,
        &instructor("박강사", "01000009002", None),
    )
    .await;

    assert_eq!(response.status(), StatusCode::OK);
    let expected = json!({ "id": id, "name": "박강사", "phone": "01000009002", "memo": null });
    assert_eq!(json_body(response).await, expected);
    assert_eq!(json_body(get(router, &uri).await).await, expected);
}

#[tokio::test]
async fn unknown_instructor_is_not_found() {
    let (_dir, _db, router) = app().await;
    let uri = format!("{URI}/999");

    let got = get(router.clone(), &uri).await;
    let patched = patch(router.clone(), &uri, &named("김강사")).await;
    let deleted = delete(router, &uri).await;

    for response in [got, patched, deleted] {
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
        assert_eq!(json_body(response).await["code"], "INSTRUCTOR_NOT_FOUND");
    }
}

#[tokio::test]
async fn deletes_instructor() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), URI, &named("김강사")).await;
    let uri = format!("{URI}/{id}");

    let response = delete(router.clone(), &uri).await;

    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert_eq!(delete(router, &uri).await.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn temp_staff_can_see_but_not_change_instructors() {
    let (_dir, _db, router) = app_as("temp_staff").await;

    let listed = get(router.clone(), URI).await;
    let created = post(router, URI, &named("김강사")).await;

    assert_eq!(listed.status(), StatusCode::OK);
    assert_eq!(created.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn announces_instructor_change() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    post(router, URI, &named("김강사")).await;

    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""instructor""#)
    );
}

#[tokio::test]
async fn nul_char_error_is_attached_to_its_own_field() {
    let (_dir, _db, router) = app().await;

    for (name, memo, field) in [("강사\0", None, "name"), ("강사", Some("메\0모"), "memo")] {
        let body = instructor(name, "010-0000-9001", memo);
        let response = post(router.clone(), "/api/instructors", &body).await;

        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(fields(&json_body(response).await), [field]);
    }
}
