//! 신규 접수(새 회원과 신청을 함께) 요청 처리 테스트.

use axum::Router;
use axum::http::{StatusCode, header};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::test_support::data::{
    insert_course, insert_drawn_course, insert_lottery_run, insert_member, insert_priority_reason,
    insert_schedule, insert_staff, insert_subject, insert_term,
};
use crate::test_support::http::{app, app_as, get, json_body, next_change, open_changes, post};

/// 학기와 강좌 셋. 요가 초급(월 10시), 요가 중급(화 10시), 한글교실(월 10시).
struct Setup {
    term_id: i64,
    yoga_basic: i64,
    yoga_middle: i64,
    hangul: i64,
}

async fn setup(db: &SqlitePool) -> Setup {
    let term_id = insert_term(db, "2027년 1학기", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let yoga = insert_subject(db, "요가", "요가", None).await.unwrap();
    let hangul_subject = insert_subject(db, "한글교실", "한글교실", None)
        .await
        .unwrap();
    let course = async |subject_id, level, weekday| {
        let id = insert_course(db, term_id, subject_id, level, None)
            .await
            .unwrap();
        insert_schedule(db, id, weekday, 600, 660, None)
            .await
            .unwrap();
        id
    };
    Setup {
        term_id,
        yoga_basic: course(yoga, Some("초급"), 1).await,
        yoga_middle: course(yoga, Some("중급"), 2).await,
        hangul: course(hangul_subject, None, 1).await,
    }
}

fn uri(term_id: i64) -> String {
    format!("/api/terms/{term_id}/intakes")
}

/// 더미 회원 칸과 신청 칸을 한 층에 둔 본문.
fn body(member_no: &str, name: &str, course_ids: &[i64], reason: Option<&str>) -> Value {
    json!({
        "memberNo": member_no,
        "name": name,
        "phoneNumber": "010-0000-0002",
        "birthDate": null,
        "gender": null,
        "courseIds": course_ids,
        "overrideReason": reason,
        "priorities": [],
    })
}

async fn members(db: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM members")
        .fetch_one(db)
        .await
        .unwrap()
}

async fn applications(db: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM applications")
        .fetch_one(db)
        .await
        .unwrap()
}

async fn applications_of(router: Router, term_id: i64, member_id: i64) -> Value {
    let uri = format!("/api/terms/{term_id}/applications?memberId={member_id}");
    json_body(get(router, &uri).await).await
}

#[tokio::test]
async fn saves_new_member_and_applications_together() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let request = body(
        "20001",
        "새회원",
        &[s.yoga_basic, s.yoga_middle],
        Some("강사 허락"),
    );

    let response = post(router.clone(), &uri(s.term_id), &request.to_string()).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let location = response.headers()[header::LOCATION]
        .to_str()
        .unwrap()
        .to_owned();
    let body = json_body(response).await;
    let member_id = body["memberId"].as_i64().unwrap();
    assert_eq!(location, format!("/api/members/{member_id}"));
    assert_eq!(body["items"][0]["courseId"], s.yoga_basic);
    assert_eq!(body["items"][1]["courseId"], s.yoga_middle);

    let member = json_body(get(router.clone(), &location).await).await;
    assert_eq!(member["memberNo"], "20001");
    assert_eq!(member["name"], "새회원");
    let list = applications_of(router, s.term_id, member_id).await;
    assert_eq!(list["items"][0]["overriddenRules"], json!([]));
    // BR-A6: 같은 과목을 둘 골라 사유로 받았다
    assert_eq!(
        list["items"][1]["overriddenRules"],
        json!(["no_same_subject"])
    );
}

#[tokio::test]
async fn br_m4_member_and_application_input_errors_come_together() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", " ", &[], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let fields: Vec<Value> = json_body(response).await["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].clone())
        .collect();
    assert_eq!(fields, [json!("name"), json!("courseIds")]);
    assert_eq!(members(&db).await, 0);
}

#[tokio::test]
async fn br_m2_duplicate_member_no_saves_no_application() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    insert_member(&db, "20001").await.unwrap();

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", "새회원", &[s.yoga_basic], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(response).await["code"], "DUPLICATE_MEMBER_NO");
    assert_eq!(members(&db).await, 1);
    assert_eq!(applications(&db).await, 0);
}

#[tokio::test]
async fn br_a5_broken_rules_save_no_member() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", "새회원", &[s.yoga_basic, s.hangul], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "RULES_BROKEN");
    assert_eq!(body["violations"][0]["rule"], "no_time_overlap");
    assert_eq!(members(&db).await, 0);
    assert_eq!(applications(&db).await, 0);
}

#[tokio::test]
async fn br_l3_drawn_course_saves_no_member() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let staff_id = insert_staff(&db, "직원2", "staff", None).await.unwrap();
    insert_lottery_run(&db, s.yoga_basic, staff_id)
        .await
        .unwrap();

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", "새회원", &[s.yoga_basic], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(response).await["code"], "COURSE_DRAWN");
    assert_eq!(members(&db).await, 0);
}

#[tokio::test]
async fn br_x2_closed_course_is_taken_as_additional_application() {
    let (_dir, db, router) = app().await;
    // 정원 2명, 신청 3명으로 추첨하고 마감했다
    let course = insert_drawn_course(&db, 2, 3, true).await;

    let response = post(
        router,
        &uri(course.term_id),
        &body("20001", "새회원", &[course.course_id], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    // 대기 1번 다음
    assert_eq!(
        json_body(response).await["items"][0]["additional"],
        json!({ "kind": "waitlisted", "waitlistNumber": 2 })
    );
}

#[tokio::test]
async fn br_s12_attaches_priorities_to_new_member_applications() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let leader = insert_priority_reason(&db, "반장").await.unwrap();
    let mut request = body("20001", "새회원", &[s.yoga_basic], None);
    request["priorities"] = json!([{ "courseId": s.yoga_basic, "reasonIds": [leader] }]);

    let response = post(router.clone(), &uri(s.term_id), &request.to_string()).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let member_id = json_body(response).await["memberId"].as_i64().unwrap();
    let list = applications_of(router, s.term_id, member_id).await;
    assert_eq!(list["items"][0]["priorityReasonIds"], json!([leader]));
}

#[tokio::test]
async fn unknown_term_saves_no_member() {
    let (_dir, db, router) = app().await;

    let response = post(
        router,
        &uri(999),
        &body("20001", "새회원", &[1], None).to_string(),
    )
    .await;

    assert_eq!(json_body(response).await["code"], "TERM_NOT_FOUND");
    assert_eq!(members(&db).await, 0);
}

#[tokio::test]
async fn read_only_cannot_take_intake() {
    let (_dir, db, router) = app_as("read_only").await;
    let s = setup(&db).await;

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", "새회원", &[s.yoga_basic], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert_eq!(members(&db).await, 0);
}

#[tokio::test]
async fn temp_staff_cannot_override_rules_in_intake() {
    let (_dir, db, router) = app_as("temp_staff").await;
    let s = setup(&db).await;

    let overridden = post(
        router.clone(),
        &uri(s.term_id),
        &body(
            "20001",
            "새회원",
            &[s.yoga_basic, s.hangul],
            Some("강사 허락"),
        )
        .to_string(),
    )
    .await;
    let plain = post(
        router,
        &uri(s.term_id),
        &body("20001", "새회원", &[s.yoga_basic], None).to_string(),
    )
    .await;

    assert_eq!(overridden.status(), StatusCode::FORBIDDEN);
    assert_eq!(plain.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn announces_member_and_application_changes() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let mut stream = open_changes(router.clone()).await;

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", "새회원", &[s.yoga_basic], None).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""member""#)
    );
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""application""#)
    );
}

#[tokio::test]
async fn nul_char_in_override_reason_is_invalid_input_and_saves_nothing() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;

    let response = post(
        router,
        &uri(s.term_id),
        &body("20001", "접수회원", &[s.yoga_basic], Some("사유\0")).to_string(),
    )
    .await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        json_body(response).await["fields"][0]["field"],
        "overrideReason"
    );
    assert_eq!(members(&db).await, 0);
    assert_eq!(applications(&db).await, 0);
}
