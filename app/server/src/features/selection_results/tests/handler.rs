//! 선발 결과 요청 처리 테스트.

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::test_support::data::{
    DrawnCourse, insert_drawn_course, insert_open_course, insert_subject, insert_term,
};
use crate::test_support::http::{app, app_as, get, json_body, post};

/// 정원 2명 강좌에 신청 5건을 추첨했다. `close`면 마감까지. 당첨 2명, 대기 3명.
async fn drawn(db: &SqlitePool, close: bool) -> DrawnCourse {
    insert_drawn_course(db, 2, 5, close).await
}

async fn result(router: Router, course: &DrawnCourse) -> Value {
    let uri = format!("/api/courses/{}/selection-result", course.course_id);
    json_body(get(router, &uri).await).await
}

fn id(entry: &Value) -> i64 {
    entry["member"]["applicationId"].as_i64().unwrap()
}

async fn withdraw(router: Router, application_id: i64) -> StatusCode {
    let uri = format!("/api/applications/{application_id}/withdrawal");
    post(router, &uri, &json!({ "reason": null }).to_string())
        .await
        .status()
}

async fn contact(router: Router, application_id: i64, result: &str) -> (StatusCode, Value) {
    let uri = format!("/api/applications/{application_id}/contacts");
    let response = post(router, &uri, &json!({ "result": result }).to_string()).await;
    let status = response.status();
    let body = if status == StatusCode::NO_CONTENT {
        Value::Null
    } else {
        json_body(response).await
    };
    (status, body)
}

async fn correct(router: Router, application_id: i64, reason: &str) -> (StatusCode, Value) {
    let uri = format!("/api/applications/{application_id}/withdrawal-correction");
    let response = post(router, &uri, &json!({ "reason": reason }).to_string()).await;
    let status = response.status();
    let body = if status == StatusCode::NO_CONTENT {
        Value::Null
    } else {
        json_body(response).await
    };
    (status, body)
}

#[tokio::test]
async fn shows_result_of_closed_course() {
    let (_dir, db, router) = app().await;
    let course = drawn(&db, true).await;

    let shown = result(router, &course).await;

    assert_eq!(shown["selected"].as_array().unwrap().len(), 2);
    assert_eq!(shown["waitlisted"][0]["waitlistNumber"], 1);
    assert!(shown["waitlisted"][0]["phoneNumber"].is_string());
    assert_eq!(shown["canRecord"], true);
    assert_eq!(shown["canCorrect"], true);
}

#[tokio::test]
async fn br_w2_read_only_sees_result_without_phone_numbers() {
    let (_dir, db, router) = app_as("read_only").await;
    let course = drawn(&db, true).await;

    let shown = result(router.clone(), &course).await;
    let selected = id(&shown["selected"][0]);

    assert_eq!(shown["waitlisted"][0]["phoneNumber"], Value::Null);
    assert_eq!(shown["canRecord"], false);
    assert_eq!(withdraw(router, selected).await, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn br_c3_not_closed_course_is_conflict() {
    let (_dir, db, router) = app().await;
    let course = drawn(&db, false).await;
    let application_id: i64 = sqlx::query_scalar("SELECT MIN(id) FROM applications")
        .fetch_one(&db)
        .await
        .unwrap();

    let shown = result(router.clone(), &course).await;
    let status = withdraw(router, application_id).await;

    assert_eq!(shown["code"], "SELECTION_NOT_CLOSED");
    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn br_t9_open_course_has_no_result() {
    let (_dir, db, router) = app().await;
    let term_id = insert_term(&db, "2027년 1학기", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let subject_id = insert_subject(&db, "탁구", "탁구", None).await.unwrap();
    let course_id = insert_open_course(&db, term_id, subject_id, None)
        .await
        .unwrap();

    let response = get(
        router,
        &format!("/api/courses/{course_id}/selection-result"),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "COURSE_TAKES_NO_APPLICATIONS");
    assert_eq!(body["rule"], "BR-T9");
}

#[tokio::test]
async fn br_w1_w3_withdrawal_opens_seat_and_turn_accepts() {
    let (_dir, db, router) = app_as("staff").await;
    let course = drawn(&db, true).await;
    let before = result(router.clone(), &course).await;
    let first = id(&before["waitlisted"][0]);
    let second = id(&before["waitlisted"][1]);

    let (full, body) = contact(router.clone(), first, "accepted").await;
    assert_eq!(full, StatusCode::CONFLICT);
    assert_eq!(body["code"], "NO_OPEN_SEAT");

    let selected = id(&before["selected"][0]);
    assert_eq!(
        withdraw(router.clone(), selected).await,
        StatusCode::NO_CONTENT
    );
    let opened = result(router.clone(), &course).await;
    assert_eq!(opened["openSeats"], 1);
    assert_eq!(opened["waitlisted"][0]["contactTurn"], true);

    let (unreachable, _) = contact(router.clone(), first, "unreachable").await;
    let (accepted, _) = contact(router.clone(), second, "accepted").await;
    let (wrong, body) = contact(router.clone(), second, "declined").await;

    assert_eq!(unreachable, StatusCode::NO_CONTENT);
    assert_eq!(accepted, StatusCode::NO_CONTENT);
    assert_eq!(wrong, StatusCode::CONFLICT);
    assert_eq!(body["code"], "SELECTION_CHANGE_NOT_ALLOWED");
    let after = result(router, &course).await;
    assert_eq!(after["openSeats"], 0);
    assert_eq!(after["waitlisted"][0]["lastContact"], "unreachable");
}

#[tokio::test]
async fn br_w8_only_admin_corrects_with_reason() {
    let (_dir, db, admin) = app().await;
    let course = drawn(&db, true).await;
    let waiting = id(&result(admin.clone(), &course).await["waitlisted"][0]);
    assert_eq!(
        withdraw(admin.clone(), waiting).await,
        StatusCode::NO_CONTENT
    );

    let (blank, body) = correct(admin.clone(), waiting, "  ").await;
    let (fixed, _) = correct(admin.clone(), waiting, "다른 회원을 잘못 누름").await;

    assert_eq!(blank, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["fields"][0]["field"], "reason");
    assert_eq!(fixed, StatusCode::NO_CONTENT);
    assert_eq!(id(&result(admin, &course).await["waitlisted"][0]), waiting);
}

#[tokio::test]
async fn correction_reason_with_nul_char_is_invalid_input() {
    let (_dir, db, admin) = app().await;
    let course = drawn(&db, true).await;
    let waiting = id(&result(admin.clone(), &course).await["waitlisted"][0]);
    assert_eq!(
        withdraw(admin.clone(), waiting).await,
        StatusCode::NO_CONTENT
    );

    let (status, body) = correct(admin, waiting, "\u{0}사유").await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["fields"][0]["field"], "reason");
}

#[tokio::test]
async fn br_w8_staff_cannot_correct() {
    let (_dir, db, router) = app_as("staff").await;
    let course = drawn(&db, true).await;
    let selected = id(&result(router.clone(), &course).await["selected"][0]);
    withdraw(router.clone(), selected).await;

    let (status, _) = correct(router.clone(), selected, "잘못 누름").await;

    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(result(router, &course).await["canCorrect"], false);
}

async fn confirm(router: Router, application_id: i64) -> (StatusCode, Value) {
    let uri = format!("/api/applications/{application_id}/confirmation");
    let response = post(router, &uri, "").await;
    let status = response.status();
    let body = if status == StatusCode::NO_CONTENT {
        Value::Null
    } else {
        json_body(response).await
    };
    (status, body)
}

async fn correct_confirmation(router: Router, application_id: i64, reason: &str) -> StatusCode {
    let uri = format!("/api/applications/{application_id}/confirmation-correction");
    post(router, &uri, &json!({ "reason": reason }).to_string())
        .await
        .status()
}

async fn require_confirmation(db: &SqlitePool) {
    sqlx::query("UPDATE terms SET confirmation_required = 1")
        .execute(db)
        .await
        .unwrap();
}

#[tokio::test]
async fn br_c2_staff_confirms_and_result_shows_it() {
    let (_dir, db, router) = app_as("staff").await;
    let course = drawn(&db, true).await;
    let selected = id(&result(router.clone(), &course).await["selected"][0]);

    let (off, body) = confirm(router.clone(), selected).await;
    require_confirmation(&db).await;
    let (on, _) = confirm(router.clone(), selected).await;

    assert_eq!(off, StatusCode::CONFLICT);
    assert_eq!(body["code"], "CONFIRMATION_NOT_REQUIRED");
    assert_eq!(body["rule"], "BR-C1");
    assert_eq!(on, StatusCode::NO_CONTENT);
    let after = result(router, &course).await;
    assert_eq!(after["selected"][0]["confirmed"], true);
    assert_eq!(after["selected"][1]["confirmed"], false);
}

#[tokio::test]
async fn br_c2_temp_staff_cannot_confirm() {
    let (_dir, db, router) = app_as("temp_staff").await;
    let course = drawn(&db, true).await;
    require_confirmation(&db).await;
    let selected = id(&result(router.clone(), &course).await["selected"][0]);

    let (status, _) = confirm(router, selected).await;

    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn br_c4_only_admin_corrects_confirmation_with_reason() {
    let (_dir, db, admin) = app().await;
    let course = drawn(&db, true).await;
    require_confirmation(&db).await;
    let selected = id(&result(admin.clone(), &course).await["selected"][0]);
    confirm(admin.clone(), selected).await;
    let (_staff_dir, staff_db, staff) = app_as("staff").await;
    let staff_course = drawn(&staff_db, true).await;
    require_confirmation(&staff_db).await;
    let staff_selected = id(&result(staff.clone(), &staff_course).await["selected"][0]);
    confirm(staff.clone(), staff_selected).await;

    let blank = correct_confirmation(admin.clone(), selected, "  ").await;
    let fixed = correct_confirmation(admin.clone(), selected, "다른 회원을 잘못 누름").await;
    let by_staff = correct_confirmation(staff, staff_selected, "잘못 누름").await;

    assert_eq!(blank, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(fixed, StatusCode::NO_CONTENT);
    assert_eq!(by_staff, StatusCode::FORBIDDEN);
    assert_eq!(
        result(admin, &course).await["selected"][0]["confirmed"],
        false
    );
}

#[tokio::test]
async fn br_c2_unconfirmed_phone_is_shown_only_when_confirmation_required() {
    let (_dir, db, router) = app_as("staff").await;
    let course = drawn(&db, true).await;

    let off = result(router.clone(), &course).await;
    require_confirmation(&db).await;
    let selected = id(&off["selected"][0]);
    confirm(router.clone(), selected).await;
    let on = result(router, &course).await;

    assert_eq!(off["selected"][0]["phoneNumber"], Value::Null);
    assert_eq!(on["selected"][0]["confirmed"], true);
    assert_eq!(on["selected"][0]["phoneNumber"], Value::Null);
    assert_eq!(on["selected"][1]["confirmed"], false);
    assert!(on["selected"][1]["phoneNumber"].is_string());
}

#[tokio::test]
async fn br_c2_temp_staff_and_read_only_do_not_see_unconfirmed_phone() {
    for role in ["temp_staff", "read_only"] {
        let (_dir, db, router) = app_as(role).await;
        let course = drawn(&db, true).await;
        require_confirmation(&db).await;

        let shown = result(router, &course).await;

        assert_eq!(shown["selected"][0]["phoneNumber"], Value::Null, "{role}");
    }
}

#[tokio::test]
async fn result_shows_contact_and_withdrawal_times_without_phone_of_withdrawn() {
    let (_dir, db, router) = app().await;
    let course = drawn(&db, true).await;
    let before = result(router.clone(), &course).await;
    contact(router.clone(), id(&before["waitlisted"][0]), "unreachable").await;
    withdraw(router.clone(), id(&before["waitlisted"][1])).await;

    let after = result(router, &course).await;

    let waiting = &after["waitlisted"][0];
    assert_eq!(waiting["unreachableCount"], 1);
    assert!(waiting["lastContactAt"].as_str().unwrap().ends_with('Z'));
    assert_eq!(after["waitlisted"][1]["unreachableCount"], 0);
    assert_eq!(after["waitlisted"][1]["lastContactAt"], Value::Null);
    let withdrawn = &after["withdrawn"][0];
    assert!(withdrawn["withdrawnAt"].as_str().unwrap().ends_with('Z'));
    assert!(withdrawn.get("phoneNumber").is_none());
}
