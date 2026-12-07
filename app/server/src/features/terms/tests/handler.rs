//! 학기 요청 처리 테스트.

use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::test_support::http::{
    app, create, create_course, create_subject, delete, get, json_body, patch, post,
};

fn term(name: &str, starts_on: Option<&str>, ends_on: Option<&str>) -> String {
    json!({ "name": name, "startsOn": starts_on, "endsOn": ends_on }).to_string()
}

fn spring() -> String {
    term("2027년 1학기", Some("2027-03-02"), Some("2027-06-30"))
}

#[tokio::test]
async fn creates_and_lists_term() {
    let (_dir, _db, router) = app().await;

    let response = post(router.clone(), "/api/terms", &spring()).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let id = json_body(response).await["id"].clone();
    let list = json_body(get(router, "/api/terms").await).await;
    assert_eq!(
        list,
        json!({ "items": [{
            "id": id,
            "name": "2027년 1학기",
            "startsOn": "2027-03-02",
            "endsOn": "2027-06-30",
            "confirmationRequired": false,
            "timeOverlapRule": true,
            "sameSubjectRule": true,
            "maxApplications": null,
            "courseCount": 0
        }]})
    );
}

#[tokio::test]
async fn empty_fields_are_field_errors() {
    let (_dir, _db, router) = app().await;

    let response = post(router, "/api/terms", &term("", None, None)).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = json_body(response).await;
    let fields: Vec<&str> = body["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].as_str().unwrap())
        .collect();
    assert_eq!(fields, ["name", "startsOn", "endsOn"]);
}

#[tokio::test]
async fn br_t2_end_before_start_is_field_error() {
    let (_dir, _db, router) = app().await;

    let body = term("거꾸로", Some("2027-06-30"), Some("2027-03-02"));
    let response = post(router, "/api/terms", &body).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(json_body(response).await["fields"][0]["field"], "endsOn");
}

#[tokio::test]
async fn wrong_date_shape_is_malformed() {
    let (_dir, _db, router) = app().await;

    let body = term("2027년 1학기", Some("2027/03/02"), Some("2027-06-30"));
    let response = post(router, "/api/terms", &body).await;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn br_t1_duplicate_name_is_conflict() {
    let (_dir, _db, router) = app().await;
    post(router.clone(), "/api/terms", &spring()).await;

    let response = post(router, "/api/terms", &spring()).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "DUPLICATE_TERM_NAME");
    assert_eq!(body["rule"], "BR-T1");
}

#[tokio::test]
async fn gets_and_updates_term() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), "/api/terms", &spring()).await;
    let uri = format!("/api/terms/{id}");

    let changed = term("2027년 봄학기", Some("2027-03-04"), Some("2027-06-27"));
    let response = patch(router.clone(), &uri, &changed).await;

    assert_eq!(response.status(), StatusCode::OK);
    let read = json_body(get(router, &uri).await).await;
    assert_eq!(read["name"], "2027년 봄학기");
    assert_eq!(read["startsOn"], "2027-03-04");
}

#[tokio::test]
async fn unknown_term_is_not_found() {
    let (_dir, _db, router) = app().await;

    let response = get(router.clone(), "/api/terms/999").await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(response).await["code"], "TERM_NOT_FOUND");
    let response = patch(router, "/api/terms/999", &spring()).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn deletes_term_without_course() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), "/api/terms", &spring()).await;
    let uri = format!("/api/terms/{id}");

    assert_eq!(
        delete(router.clone(), &uri).await.status(),
        StatusCode::NO_CONTENT
    );
    assert_eq!(delete(router, &uri).await.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn br_t5_term_with_course_is_conflict() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), "/api/terms", &spring()).await;
    let subject_id = create_subject(router.clone(), "요가").await;
    create_course(router.clone(), id, subject_id, None).await;

    let response = delete(router, &format!("/api/terms/{id}")).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "TERM_IN_USE");
    assert_eq!(body["rule"], "BR-T5");
}

#[tokio::test]
async fn br_c1_confirmation_required_is_kept_unless_sent() {
    let (_dir, _db, router) = app().await;
    let body = json!({
        "name": "2027년 1학기",
        "startsOn": "2027-03-02",
        "endsOn": "2027-06-30",
        "confirmationRequired": true,
    });
    let id = create(router.clone(), "/api/terms", &body.to_string()).await;
    let uri = format!("/api/terms/{id}");

    // 칸을 빼고 고치면 그대로
    let renamed = term("2027년 봄학기", Some("2027-03-02"), Some("2027-06-30"));
    let kept = json_body(patch(router.clone(), &uri, &renamed).await).await;
    let mut off = body.clone();
    off["confirmationRequired"] = json!(false);
    let turned_off = json_body(patch(router, &uri, &off.to_string()).await).await;

    assert_eq!(kept["confirmationRequired"], true);
    assert_eq!(turned_off["confirmationRequired"], false);
}

#[tokio::test]
async fn br_a1_a3_new_term_starts_with_default_rules() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), "/api/terms", &spring()).await;

    let read = json_body(get(router, &format!("/api/terms/{id}")).await).await;

    assert_eq!(read["timeOverlapRule"], true);
    assert_eq!(read["sameSubjectRule"], true);
    assert_eq!(read["maxApplications"], Value::Null);
}

#[tokio::test]
async fn br_a1_a3_rules_are_kept_unless_sent_and_null_means_no_limit() {
    let (_dir, _db, router) = app().await;
    let body = json!({
        "name": "2027년 1학기",
        "startsOn": "2027-03-02",
        "endsOn": "2027-06-30",
        "timeOverlapRule": false,
        "sameSubjectRule": false,
        "maxApplications": 3,
    });
    let id = create(router.clone(), "/api/terms", &body.to_string()).await;
    let uri = format!("/api/terms/{id}");

    // 칸을 빼고 고치면 그대로
    let renamed = term("2027년 봄학기", Some("2027-03-02"), Some("2027-06-30"));
    let kept = json_body(patch(router.clone(), &uri, &renamed).await).await;
    // null이면 제한 없음
    let mut unlimited = body.clone();
    unlimited["maxApplications"] = Value::Null;
    let unlimited = json_body(patch(router, &uri, &unlimited.to_string()).await).await;

    assert_eq!(kept["timeOverlapRule"], false);
    assert_eq!(kept["sameSubjectRule"], false);
    assert_eq!(kept["maxApplications"], 3);
    assert_eq!(unlimited["timeOverlapRule"], false);
    assert_eq!(unlimited["maxApplications"], Value::Null);
}

#[tokio::test]
async fn br_a3_max_applications_out_of_range_is_invalid_with_other_fields() {
    let (_dir, db, router) = app().await;
    let body = json!({
        "name": " ",
        "startsOn": "2027-03-02",
        "endsOn": "2027-06-30",
        "maxApplications": 51,
    });

    let response = post(router, "/api/terms", &body.to_string()).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let fields: Vec<Value> = json_body(response).await["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].clone())
        .collect();
    assert_eq!(fields, [json!("name"), json!("maxApplications")]);
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM terms")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn term_tells_its_course_count() {
    let (_dir, _db, router) = app().await;
    let id = create(router.clone(), "/api/terms", &spring()).await;
    let autumn = term("2027년 2학기", Some("2027-09-01"), Some("2027-12-31"));
    let other_id = create(router.clone(), "/api/terms", &autumn).await;
    for name in ["요가", "서예"] {
        let subject_id = create_subject(router.clone(), name).await;
        create_course(router.clone(), id, subject_id, None).await;
    }
    let uri = format!("/api/terms/{id}");

    let list = json_body(get(router.clone(), "/api/terms").await).await;
    let one = json_body(get(router.clone(), &uri).await).await;
    let updated = json_body(patch(router, &uri, &spring()).await).await;

    // 시작일이 늦은 학기부터. 다른 학기의 강좌는 세지 않는다
    assert_eq!(list["items"][0]["id"], other_id);
    assert_eq!(list["items"][0]["courseCount"], 0);
    assert_eq!(list["items"][1]["courseCount"], 2);
    assert_eq!(one["courseCount"], 2);
    assert_eq!(updated["courseCount"], 2);
}
