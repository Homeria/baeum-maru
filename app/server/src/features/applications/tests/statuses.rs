//! 강좌 현황 테스트.

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::test_support::data::{
    insert_application, insert_course, insert_drawn_course, insert_member, insert_open_course,
    insert_priority_reason, insert_staff, insert_subject, insert_term,
};
use crate::test_support::http::{app, app_as, get, json_body, post};

async fn statuses(router: Router, term_id: i64) -> Value {
    let uri = format!("/api/terms/{term_id}/course-statuses");
    json_body(get(router, &uri).await).await
}

async fn attach(db: &SqlitePool, application_id: i64, reason_id: i64) {
    sqlx::query("INSERT INTO application_priorities (application_id, reason_id) VALUES (?, ?)")
        .bind(application_id)
        .bind(reason_id)
        .execute(db)
        .await
        .unwrap();
}

#[tokio::test]
async fn every_course_before_draw_has_counts_without_summary() {
    let (_dir, db, router) = app_as("read_only").await;
    let term_id = insert_term(&db, "2027년 1학기", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let other_term = insert_term(&db, "2027년 2학기", "2027-09-01", "2027-12-31")
        .await
        .unwrap();
    let yoga = insert_subject(&db, "요가", "요가", None).await.unwrap();
    let full = insert_course(&db, term_id, yoga, Some("초급"), None)
        .await
        .unwrap();
    let empty = insert_course(&db, term_id, yoga, Some("중급"), None)
        .await
        .unwrap();
    insert_course(&db, other_term, yoga, None, None)
        .await
        .unwrap();
    let staff_id = insert_staff(&db, "직원1", "staff", None).await.unwrap();
    let leader = insert_priority_reason(&db, "반장").await.unwrap();
    let veteran = insert_priority_reason(&db, "국가유공자").await.unwrap();
    let mut applications = Vec::new();
    // 포기한 신청은 세지 않는다
    for (number, status) in [
        ("00001", "submitted"),
        ("00002", "submitted"),
        ("00003", "withdrawn"),
    ] {
        let member_id = insert_member(&db, number).await.unwrap();
        applications.push(
            insert_application(&db, member_id, full, status, staff_id)
                .await
                .unwrap(),
        );
    }
    // 사유가 둘이어도 한 명으로 센다
    attach(&db, applications[0], leader).await;
    attach(&db, applications[0], veteran).await;
    attach(&db, applications[2], leader).await;

    let shown = statuses(router, term_id).await;

    assert_eq!(
        shown,
        json!({ "items": [
            {
                "courseId": full, "applicationCount": 2, "guaranteedCount": 1,
                "selectionStage": "not_drawn", "selectionSummary": null
            },
            {
                "courseId": empty, "applicationCount": 0, "guaranteedCount": 0,
                "selectionStage": "not_drawn", "selectionSummary": null
            }
        ] })
    );
}

#[tokio::test]
async fn drawn_course_has_no_summary_until_closed() {
    let (_dir, db, router) = app().await;
    let course = insert_drawn_course(&db, 2, 5, false).await;

    let shown = statuses(router, course.term_id).await;

    assert_eq!(shown["items"][0]["selectionStage"], "drawn");
    assert_eq!(shown["items"][0]["selectionSummary"], Value::Null);
}

#[tokio::test]
async fn closed_course_has_summary() {
    let (_dir, db, router) = app().await;
    let course = insert_drawn_course(&db, 2, 5, true).await;
    let result_uri = format!("/api/courses/{}/selection-result", course.course_id);
    let result = json_body(get(router.clone(), &result_uri).await).await;
    let leaving = &result["selected"][0]["member"]["applicationId"];
    let uri = format!("/api/applications/{leaving}/withdrawal");
    let response = post(router.clone(), &uri, r#"{"reason":null}"#).await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);

    let shown = statuses(router, course.term_id).await;

    let item = &shown["items"][0];
    assert_eq!(
        *item,
        json!({
            "courseId": course.course_id, "applicationCount": 4, "guaranteedCount": 0,
            "selectionStage": "closed",
            "selectionSummary": {
                "selected": 1, "unconfirmed": 0, "waitlisted": 3, "withdrawn": 1,
                "openSeats": 1,
                "nextAdditional": { "kind": "waitlisted", "waitlistNumber": 4 }
            }
        })
    );
}

#[tokio::test]
async fn br_c2_unconfirmed_counts_only_when_confirmation_required() {
    let (_dir, db, router) = app().await;
    let course = insert_drawn_course(&db, 2, 5, true).await;
    sqlx::query("UPDATE terms SET confirmation_required = 1")
        .execute(&db)
        .await
        .unwrap();
    let result_uri = format!("/api/courses/{}/selection-result", course.course_id);
    let result = json_body(get(router.clone(), &result_uri).await).await;
    let selected = &result["selected"][0]["member"]["applicationId"];
    let uri = format!("/api/applications/{selected}/confirmation");

    let before = statuses(router.clone(), course.term_id).await;
    let response = post(router.clone(), &uri, "").await;
    let after = statuses(router, course.term_id).await;

    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert_eq!(before["items"][0]["selectionSummary"]["unconfirmed"], 2);
    assert_eq!(after["items"][0]["selectionSummary"]["unconfirmed"], 1);
    // 확정해도 당첨자로 센다
    assert_eq!(after["items"][0]["selectionSummary"]["selected"], 2);
}

#[tokio::test]
async fn unknown_term_is_not_found() {
    let (_dir, _db, router) = app().await;

    let response = get(router, "/api/terms/999/course-statuses").await;

    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(response).await["code"], "TERM_NOT_FOUND");
}

#[tokio::test]
async fn br_t9_open_course_has_no_status() {
    let (_dir, db, router) = app_as("read_only").await;
    let term_id = insert_term(&db, "2027년 1학기", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let tennis = insert_subject(&db, "탁구", "탁구", None).await.unwrap();
    let taking = insert_course(&db, term_id, tennis, Some("초급"), None)
        .await
        .unwrap();
    insert_open_course(&db, term_id, tennis, None)
        .await
        .unwrap();

    let body = statuses(router, term_id).await;

    let ids: Vec<&Value> = body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| &item["courseId"])
        .collect();
    assert_eq!(ids, [&json!(taking)]);
}
