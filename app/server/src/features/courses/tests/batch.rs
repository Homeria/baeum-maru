//! 강좌 여러 개 저장(`POST /api/terms/{termId}/courses/batch`) 테스트.

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::test_support::http::{
    app, app_as, create, create_subject, create_term, get, json_body, post,
};

fn batch_uri(term_id: i64) -> String {
    format!("/api/terms/{term_id}/courses/batch")
}

/// 강좌 한 줄. 월요일 10~11시, 정원 20명.
fn item(subject_id: Value, level: &str, section: Value, number: Value) -> Value {
    json!({
        "number": number,
        "subjectId": subject_id,
        "level": level,
        "section": section,
        "capacity": 20,
        "instructorId": null,
        "schedules": [{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }],
    })
}

fn batch(items: Vec<Value>) -> String {
    json!({ "items": items }).to_string()
}

/// 학기 하나와 과목(요가). (학기 id, 과목 id)
async fn setup(router: &Router) -> (i64, i64) {
    let term_id = create_term(router.clone()).await;
    let yoga = create_subject(router.clone(), "요가").await;
    (term_id, yoga)
}

async fn course_count(router: Router, term_id: i64) -> usize {
    let uri = format!("/api/terms/{term_id}/courses");
    json_body(get(router, &uri).await).await["items"]
        .as_array()
        .unwrap()
        .len()
}

/// (칸 이름, 문장) 목록.
fn fields(body: &Value) -> Vec<(String, String)> {
    body["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| {
            (
                field["field"].as_str().unwrap().to_owned(),
                field["message"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

fn field_names(body: &Value) -> Vec<String> {
    fields(body).into_iter().map(|(field, _)| field).collect()
}

#[tokio::test]
async fn saves_every_course_and_returns_ids_in_order() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    let body = batch(vec![
        item(json!(yoga), "초급", json!("1반"), json!(101)),
        item(json!(yoga), "초급", json!("2반"), json!(102)),
        item(json!(yoga), "중급", json!(null), json!(null)),
    ]);

    let response = post(router.clone(), &batch_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let ids = json_body(response).await["ids"].clone();
    assert_eq!(ids.as_array().unwrap().len(), 3);
    let list = json_body(get(router, &format!("/api/terms/{term_id}/courses")).await).await;
    let saved: Vec<(&Value, &Value)> = list["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|course| (&course["id"], &course["section"]))
        .collect();
    // 번호 순서라 요청 순서와 같다
    assert_eq!(
        saved,
        [
            (&ids[0], &json!("1반")),
            (&ids[1], &json!("2반")),
            (&ids[2], &Value::Null),
        ]
    );
}

#[tokio::test]
async fn takes_1_to_50_courses() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    let too_many = (1..=51)
        .map(|n| item(json!(yoga), "초급", json!(format!("{n}반")), json!(null)))
        .collect();

    for body in [batch(Vec::new()), batch(too_many)] {
        let response = post(router.clone(), &batch_uri(term_id), &body).await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(field_names(&json_body(response).await), ["items"]);
    }
    assert_eq!(course_count(router, term_id).await, 0);
}

#[tokio::test]
async fn collects_input_errors_of_every_row_and_saves_nothing() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    let mut no_capacity = item(json!(yoga), "초급", json!("1반"), json!(null));
    no_capacity["capacity"] = Value::Null;
    let mut no_schedule = item(json!(yoga), "중급", json!(null), json!(0));
    no_schedule["schedules"] = json!([]);
    let body = batch(vec![
        no_capacity,
        item(json!(yoga), "초급", json!("2반"), json!(null)),
        no_schedule,
    ]);

    let response = post(router.clone(), &batch_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        field_names(&json_body(response).await),
        ["items[0].capacity", "items[2].number", "items[2].schedules"]
    );
    assert_eq!(course_count(router, term_id).await, 0);
}

#[tokio::test]
async fn missing_subject_names_its_row() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    let body = batch(vec![
        item(json!(yoga), "초급", json!(null), json!(null)),
        item(json!(yoga + 100), "초급", json!(null), json!(null)),
    ]);

    let response = post(router.clone(), &batch_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        field_names(&json_body(response).await),
        ["items[1].subjectId"]
    );
    assert_eq!(course_count(router, term_id).await, 0);
}

#[tokio::test]
async fn br_t3_conflicts_with_earlier_row_or_saved_course() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    create(
        router.clone(),
        &format!("/api/terms/{term_id}/courses"),
        &item(json!(yoga), "초급", json!(null), json!(null)).to_string(),
    )
    .await;
    let body = batch(vec![
        item(json!(yoga), "초급", json!(null), json!(null)),
        item(json!(yoga), "중급", json!(null), json!(null)),
        item(json!(yoga), "중급", json!(null), json!(null)),
    ]);

    let response = post(router.clone(), &batch_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "DUPLICATE_COURSE");
    assert_eq!(body["rule"], "BR-T3");
    assert_eq!(
        fields(&body),
        [
            (
                "items[0].section".to_owned(),
                "이 학기에 과목·수준·반이 같은 강좌가 이미 있습니다".to_owned()
            ),
            (
                "items[2].section".to_owned(),
                "2번째 강좌와 과목·수준·반이 같습니다".to_owned()
            ),
        ]
    );
    assert_eq!(course_count(router, term_id).await, 1);
}

#[tokio::test]
async fn br_t8_conflicts_with_earlier_row_or_saved_course() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    create(
        router.clone(),
        &format!("/api/terms/{term_id}/courses"),
        &item(json!(yoga), "고급", json!(null), json!(201)).to_string(),
    )
    .await;
    let body = batch(vec![
        item(json!(yoga), "초급", json!(null), json!(101)),
        item(json!(yoga), "중급", json!(null), json!(101)),
        item(json!(yoga), "상급", json!(null), json!(201)),
    ]);

    let response = post(router.clone(), &batch_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "DUPLICATE_COURSE_NUMBER");
    assert_eq!(body["rule"], "BR-T8");
    assert_eq!(
        fields(&body),
        [
            (
                "items[1].number".to_owned(),
                "1번째 강좌와 같은 강좌 번호입니다".to_owned()
            ),
            (
                "items[2].number".to_owned(),
                "이 학기에 같은 강좌 번호가 이미 있습니다".to_owned()
            ),
        ]
    );
    assert_eq!(course_count(router, term_id).await, 1);
}

#[tokio::test]
async fn br_t3_comes_before_br_t8() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    let body = batch(vec![
        item(json!(yoga), "초급", json!(null), json!(101)),
        item(json!(yoga), "중급", json!(null), json!(101)),
        item(json!(yoga), "초급", json!(null), json!(null)),
    ]);

    let response = post(router, &batch_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "DUPLICATE_COURSE");
    assert_eq!(field_names(&body), ["items[2].section"]);
}

#[tokio::test]
async fn bad_weekday_is_malformed_and_unknown_term_is_not_found() {
    let (_dir, _db, router) = app().await;
    let (term_id, yoga) = setup(&router).await;
    let mut bad = item(json!(yoga), "초급", json!(null), json!(null));
    bad["schedules"][0]["weekday"] = json!(8);

    let response = post(router.clone(), &batch_uri(term_id), &batch(vec![bad])).await;
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);

    let good = batch(vec![item(json!(yoga), "초급", json!(null), json!(null))]);
    let response = post(router, &batch_uri(term_id + 100), &good).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn read_only_cannot_save() {
    let (_dir, _db, router) = app_as("read_only").await;

    let response = post(router, &batch_uri(1), &batch(Vec::new())).await;

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}
