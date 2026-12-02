//! 강좌의 강사 테스트 (BR-I2, BR-I3, BR-T7).

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::db::test_support::insert_drawn_course;
use crate::server::test_support::{
    app, create, create_subject, create_term, delete, get, json_body, next_change, open_changes,
    patch, post,
};

/// 지어낸 강사 휴대전화.
const PHONE: &str = "01000009001";

async fn create_instructor(router: &Router, name: &str) -> i64 {
    let body = json!({ "name": name, "phone": PHONE, "memo": "요가 담당" });
    create(router.clone(), "/api/instructors", &body.to_string()).await
}

fn course(subject_id: i64, instructor_id: Value) -> String {
    json!({
        "subjectId": subject_id,
        "level": null,
        "section": null,
        "capacity": 20,
        "instructorId": instructor_id,
        "schedules": [{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }],
    })
    .to_string()
}

/// 학기 하나와 그 학기의 요가 강좌(강사 `instructor_id`). (학기 id, 과목 id, 강좌 id)
async fn course_with(router: &Router, instructor_id: Value) -> (i64, i64, i64) {
    let term_id = create_term(router.clone()).await;
    let subject_id = create_subject(router.clone(), "요가").await;
    let uri = format!("/api/terms/{term_id}/courses");
    let course_id = create(router.clone(), &uri, &course(subject_id, instructor_id)).await;
    (term_id, subject_id, course_id)
}

async fn get_course(router: &Router, course_id: i64) -> Value {
    json_body(get(router.clone(), &format!("/api/courses/{course_id}")).await).await
}

#[tokio::test]
async fn course_shows_its_instructor() {
    let (_dir, _db, router) = app().await;
    let instructor_id = create_instructor(&router, "김강사").await;

    let (_, _, course_id) = course_with(&router, json!(instructor_id)).await;

    let course = get_course(&router, course_id).await;
    assert_eq!(course["instructorId"], instructor_id);
    assert_eq!(course["instructorName"], "김강사");
    // 강사 연락처와 메모는 강좌 응답에 퍼뜨리지 않는다
    let text = course.to_string();
    assert!(!text.contains(PHONE), "{text}");
    assert!(!text.contains("요가 담당"), "{text}");
}

#[tokio::test]
async fn unknown_instructor_is_field_error_with_other_references() {
    let (_dir, _db, router) = app().await;
    let term_id = create_term(router.clone()).await;

    let uri = format!("/api/terms/{term_id}/courses");
    let response = post(router, &uri, &course(999, json!(998))).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = json_body(response).await;
    assert_eq!(body["fields"][0]["field"], "subjectId");
    assert_eq!(body["fields"][1]["field"], "instructorId");
    assert_eq!(
        body["fields"][1]["message"],
        "목록에 없는 강사입니다. 다시 골라 주세요"
    );
}

#[tokio::test]
async fn br_i2_instructor_used_by_course_is_conflict() {
    let (_dir, _db, router) = app().await;
    let instructor_id = create_instructor(&router, "김강사").await;
    course_with(&router, json!(instructor_id)).await;

    let response = delete(router, &format!("/api/instructors/{instructor_id}")).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "INSTRUCTOR_IN_USE");
    assert_eq!(body["rule"], "BR-I2");
}

#[tokio::test]
async fn br_i2_instructor_can_be_deleted_after_course_lets_go() {
    let (_dir, _db, router) = app().await;
    let instructor_id = create_instructor(&router, "김강사").await;
    let (_, subject_id, course_id) = course_with(&router, json!(instructor_id)).await;
    let uri = format!("/api/courses/{course_id}");
    patch(router.clone(), &uri, &course(subject_id, json!(null))).await;

    let response = delete(router, &format!("/api/instructors/{instructor_id}")).await;

    assert_eq!(response.status(), StatusCode::NO_CONTENT);
}

/// 강좌의 신청마다 (id, 상태).
async fn application_states(db: &SqlitePool, course_id: i64) -> Vec<(i64, String)> {
    sqlx::query_as("SELECT id, status FROM applications WHERE course_id = ? ORDER BY id")
        .bind(course_id)
        .fetch_all(db)
        .await
        .unwrap()
}

#[tokio::test]
async fn br_i3_instructor_changes_after_selection_closed_without_touching_results() {
    let (_dir, db, router) = app().await;
    // 강사 없이 신청 3명, 추첨하고 선발 마감까지 한 강좌
    let drawn = insert_drawn_course(&db, 2, 3, true).await;
    let subject_id: i64 = sqlx::query_scalar("SELECT subject_id FROM courses WHERE id = ?")
        .bind(drawn.course_id)
        .fetch_one(&db)
        .await
        .unwrap();
    let before = application_states(&db, drawn.course_id).await;
    let instructor_id = create_instructor(&router, "김강사").await;
    let uri = format!("/api/courses/{}", drawn.course_id);

    let set = patch(
        router.clone(),
        &uri,
        &course(subject_id, json!(instructor_id)),
    )
    .await;
    let cleared = patch(router.clone(), &uri, &course(subject_id, json!(null))).await;

    assert_eq!(set.status(), StatusCode::OK);
    assert_eq!(json_body(set).await["instructorName"], "김강사");
    assert_eq!(cleared.status(), StatusCode::OK);
    assert_eq!(json_body(cleared).await["instructorId"], json!(null));
    assert_eq!(application_states(&db, drawn.course_id).await, before);
}

#[tokio::test]
async fn renamed_instructor_shows_in_course_and_announces_both() {
    let (_dir, _db, router) = app().await;
    let instructor_id = create_instructor(&router, "김강사").await;
    let (_, _, course_id) = course_with(&router, json!(instructor_id)).await;
    let mut stream = open_changes(router.clone()).await;

    let body = json!({ "name": "박강사", "phone": PHONE, "memo": null }).to_string();
    let uri = format!("/api/instructors/{instructor_id}");
    let response = patch(router.clone(), &uri, &body).await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""instructor""#)
    );
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""course""#)
    );
    let course = get_course(&router, course_id).await;
    assert_eq!(course["instructorName"], "박강사");
}

#[tokio::test]
async fn br_t7_term_setup_copies_instructor() {
    let (_dir, _db, router) = app().await;
    let instructor_id = create_instructor(&router, "김강사").await;
    let (term_id, _, course_id) = course_with(&router, json!(instructor_id)).await;
    let body = json!({
        "name": "2027년 2학기",
        "startsOn": "2027-09-01",
        "endsOn": "2027-12-20",
        "fromTermId": term_id,
        "courseIds": [course_id],
    });

    let response = post(router.clone(), "/api/term-setups", &body.to_string()).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let new_term = json_body(response).await["termId"].as_i64().unwrap();
    let uri = format!("/api/terms/{new_term}/courses");
    let copied = json_body(get(router, &uri).await).await;
    assert_eq!(copied["items"][0]["instructorId"], instructor_id);
}
