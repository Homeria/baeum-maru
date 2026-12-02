//! 강사 요청 처리 테스트.

use axum::http::{StatusCode, header};
use serde_json::{Value, json};

use crate::infra::clock::local_today;
use crate::server::test_support::{
    app, app_as, create, delete, get, json_body, next_change, open_changes, patch, post,
};

const URI: &str = "/api/instructors";

fn instructor(name: &str, birth_year: Option<i64>) -> String {
    json!({ "name": name, "birthYear": birth_year }).to_string()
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

    let response = post(router.clone(), URI, &instructor(" 김강사 ", Some(1965))).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let location = response.headers()[header::LOCATION]
        .to_str()
        .unwrap()
        .to_owned();
    let id = json_body(response).await["id"].clone();
    assert_eq!(location, format!("{URI}/{id}"));
    assert_eq!(
        json_body(get(router, URI).await).await,
        json!({ "items": [{ "id": id, "name": "김강사", "birthYear": 1965 }] })
    );
}

#[tokio::test]
async fn br_i1_same_name_is_allowed_and_listed_by_birth_year() {
    let (_dir, _db, router) = app().await;
    let none = create(router.clone(), URI, &instructor("김강사", None)).await;
    let late = create(router.clone(), URI, &instructor("김강사", Some(1972))).await;
    let early = create(router.clone(), URI, &instructor("김강사", Some(1965))).await;
    let other = create(router.clone(), URI, &instructor("가강사", None)).await;

    let list = json_body(get(router, URI).await).await;

    let ids: Vec<&Value> = list["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| &item["id"])
        .collect();
    assert_eq!(
        ids,
        [&json!(other), &json!(early), &json!(late), &json!(none)]
    );
}

#[tokio::test]
async fn br_i1_invalid_input_returns_every_field() {
    let (_dir, _db, router) = app().await;

    let response = post(router, URI, &instructor(" ", Some(1899))).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(fields(&json_body(response).await), ["name", "birthYear"]);
}

#[tokio::test]
async fn br_i1_birth_year_runs_up_to_this_year() {
    let (_dir, _db, router) = app().await;
    let this_year = i64::from(local_today().year());

    let now = post(router.clone(), URI, &instructor("김강사", Some(this_year))).await;
    let next = post(router, URI, &instructor("김강사", Some(this_year + 1))).await;

    assert_eq!(now.status(), StatusCode::CREATED);
    assert_eq!(next.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(fields(&json_body(next).await), ["birthYear"]);
}

#[tokio::test]
async fn gets_and_updates_instructor() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), URI, &instructor("김강사", Some(1965))).await;
    let uri = format!("{URI}/{id}");

    let response = patch(router.clone(), &uri, &instructor("박강사", None)).await;

    assert_eq!(response.status(), StatusCode::OK);
    let expected = json!({ "id": id, "name": "박강사", "birthYear": null });
    assert_eq!(json_body(response).await, expected);
    assert_eq!(json_body(get(router, &uri).await).await, expected);
}

#[tokio::test]
async fn unknown_instructor_is_not_found() {
    let (_dir, _db, router) = app().await;
    let uri = format!("{URI}/999");

    let got = get(router.clone(), &uri).await;
    let patched = patch(router.clone(), &uri, &instructor("김강사", None)).await;
    let deleted = delete(router, &uri).await;

    for response in [got, patched, deleted] {
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
        assert_eq!(json_body(response).await["code"], "INSTRUCTOR_NOT_FOUND");
    }
}

#[tokio::test]
async fn deletes_instructor() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), URI, &instructor("김강사", None)).await;
    let uri = format!("{URI}/{id}");

    let response = delete(router.clone(), &uri).await;

    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert_eq!(delete(router, &uri).await.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn temp_staff_can_see_but_not_change_instructors() {
    let (_dir, _db, router) = app_as("temp_staff").await;

    let listed = get(router.clone(), URI).await;
    let created = post(router, URI, &instructor("김강사", None)).await;

    assert_eq!(listed.status(), StatusCode::OK);
    assert_eq!(created.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn announces_instructor_change() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    post(router, URI, &instructor("김강사", None)).await;

    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""instructor""#)
    );
}
