//! 신청 요청 처리 테스트.

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::test_support::data::{
    DrawnCourse, insert_application, insert_course, insert_drawn_course, insert_lottery_run,
    insert_member, insert_open_course, insert_priority_reason, insert_schedule, insert_staff,
    insert_subject, insert_term,
};
use crate::test_support::http::{app, app_as, delete_with_body, get, json_body, post, put};

/// 학기, 회원과 강좌 셋. 요가 초급(월 10시), 요가 중급(화 10시), 한글교실(월 10시).
///
/// 강좌를 만들 수 없는 역할도 시험하려고 DB에 바로 넣는다.
struct Setup {
    term_id: i64,
    member_id: i64,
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
        member_id: insert_member(db, "00001").await.unwrap(),
        yoga_basic: course(yoga, Some("초급"), 1).await,
        yoga_middle: course(yoga, Some("중급"), 2).await,
        hangul: course(hangul_subject, None, 1).await,
    }
}

impl Setup {
    fn uri(&self) -> String {
        format!("/api/terms/{}/applications", self.term_id)
    }

    fn body(&self, course_ids: &[i64], reason: Option<&str>) -> String {
        json!({
            "memberId": self.member_id,
            "courseIds": course_ids,
            "overrideReason": reason,
            "priorities": [],
        })
        .to_string()
    }

    /// `course_id` 하나를 고르고 우선 배정 사유 `reason_ids`를 붙인 본문.
    fn body_with_priorities(&self, course_id: i64, reason_ids: &[i64]) -> String {
        json!({
            "memberId": self.member_id,
            "courseIds": [course_id],
            "overrideReason": null,
            "priorities": [{ "courseId": course_id, "reasonIds": reason_ids }],
        })
        .to_string()
    }

    async fn list(&self, router: Router) -> Value {
        let uri = format!("{}?memberId={}", self.uri(), self.member_id);
        json_body(get(router, &uri).await).await
    }
}

#[tokio::test]
async fn submits_and_lists_applications_and_statuses() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;

    let response = post(
        router.clone(),
        &s.uri(),
        &s.body(&[s.yoga_basic, s.yoga_middle], Some("강사 허락")),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let items = json_body(response).await["items"].clone();
    let ids = json!(
        items
            .as_array()
            .unwrap()
            .iter()
            .map(|item| item["id"].clone())
            .collect::<Vec<_>>()
    );
    let list = s.list(router.clone()).await;
    assert_eq!(list["items"][0]["id"], ids[0]);
    assert_eq!(list["items"][0]["courseId"], s.yoga_basic);
    assert_eq!(list["items"][0]["overriddenRules"], json!([]));
    assert_eq!(
        list["items"][1]["overriddenRules"],
        json!(["no_same_subject"])
    );
    let statuses_uri = format!("/api/terms/{}/course-statuses", s.term_id);
    let statuses = json_body(get(router, &statuses_uri).await).await;
    for course_id in [s.yoga_basic, s.yoga_middle] {
        let status = statuses["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|item| item["courseId"] == course_id)
            .unwrap();
        assert_eq!(status["applicationCount"], 1);
    }
}

#[tokio::test]
async fn br_a5_broken_rules_are_conflict_with_violations() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let first = post(router.clone(), &s.uri(), &s.body(&[s.yoga_basic], None)).await;
    assert_eq!(first.status(), StatusCode::CREATED);

    let response = post(
        router.clone(),
        &s.uri(),
        &s.body(&[s.hangul, s.yoga_basic], None),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "RULES_BROKEN");
    assert_eq!(body["rule"], "BR-A5");
    assert_eq!(
        body["violations"],
        json!([
            { "courseId": s.hangul, "rule": "no_time_overlap",
              "otherCourseId": s.yoga_basic, "canOverride": true },
            { "courseId": s.yoga_basic, "rule": "no_duplicate",
              "otherCourseId": s.yoga_basic, "canOverride": false },
            { "courseId": s.yoga_basic, "rule": "no_time_overlap",
              "otherCourseId": s.hangul, "canOverride": true },
        ])
    );
    assert_eq!(s.list(router).await["items"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn br_l3_drawn_course_is_conflict() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let staff_id = insert_staff(&db, "직원2", "staff", None).await.unwrap();
    insert_lottery_run(&db, s.yoga_basic, staff_id)
        .await
        .unwrap();

    let response = post(router, &s.uri(), &s.body(&[s.yoga_basic], None)).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "COURSE_DRAWN");
    assert_eq!(body["rule"], "BR-L3");
}

#[tokio::test]
async fn br_t9_open_course_takes_no_application() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let tennis = insert_subject(&db, "탁구", "탁구", None).await.unwrap();
    let open = insert_open_course(&db, s.term_id, tennis, None)
        .await
        .unwrap();

    // 함께 고른 다른 강좌도 저장하지 않는다
    let response = post(
        router.clone(),
        &s.uri(),
        &s.body(&[s.yoga_basic, open], None),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "COURSE_TAKES_NO_APPLICATIONS");
    assert_eq!(body["rule"], "BR-T9");
    assert_eq!(s.list(router).await["items"], json!([]));
}

#[tokio::test]
async fn br_a6_temp_staff_cannot_override_but_can_submit() {
    let (_dir, db, router) = app_as("temp_staff").await;
    let s = setup(&db).await;

    let overridden = post(
        router.clone(),
        &s.uri(),
        &s.body(&[s.yoga_basic, s.hangul], Some("강사 허락")),
    )
    .await;
    let plain = post(router, &s.uri(), &s.body(&[s.yoga_basic], None)).await;

    assert_eq!(overridden.status(), StatusCode::FORBIDDEN);
    assert_eq!(plain.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn read_only_cannot_submit() {
    let (_dir, db, router) = app_as("read_only").await;
    let s = setup(&db).await;

    let response = post(router, &s.uri(), &s.body(&[s.yoga_basic], None)).await;

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn empty_courses_and_long_reason_are_field_errors() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;

    let empty = post(router.clone(), &s.uri(), &s.body(&[], None)).await;
    let long_reason = "가".repeat(101);
    let long = post(
        router,
        &s.uri(),
        &s.body(&[s.yoga_basic], Some(&long_reason)),
    )
    .await;

    assert_eq!(empty.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(json_body(empty).await["fields"][0]["field"], "courseIds");
    assert_eq!(long.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        json_body(long).await["fields"][0]["field"],
        "overrideReason"
    );
}

#[tokio::test]
async fn unknown_term_member_and_course_are_not_found() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let unknown_member = json!({ "memberId": 999, "courseIds": [s.yoga_basic], "overrideReason": null, "priorities": [] });

    let term = post(
        router.clone(),
        "/api/terms/999/applications",
        &s.body(&[s.yoga_basic], None),
    )
    .await;
    let member = post(router.clone(), &s.uri(), &unknown_member.to_string()).await;
    let course = post(router, &s.uri(), &s.body(&[999], None)).await;

    assert_eq!(json_body(term).await["code"], "TERM_NOT_FOUND");
    assert_eq!(json_body(member).await["code"], "MEMBER_NOT_FOUND");
    assert_eq!(json_body(course).await["code"], "COURSE_NOT_FOUND");
}

async fn delete_with(router: Router, uri: &str, reason: Option<&str>) -> StatusCode {
    let body = json!({ "reason": reason }).to_string();
    delete_with_body(router, uri, &body).await.status()
}

#[tokio::test]
async fn br_d1_d3_deletes_submitted_application_with_record() {
    let (_dir, db, router) = app_as("temp_staff").await;
    let s = setup(&db).await;
    let response = post(router.clone(), &s.uri(), &s.body(&[s.yoga_basic], None)).await;
    let id = json_body(response).await["items"][0]["id"]
        .as_i64()
        .unwrap();
    let uri = format!("/api/applications/{id}");

    let status = delete_with(router.clone(), &uri, Some(" 잘못 고름 ")).await;

    assert_eq!(status, StatusCode::NO_CONTENT);
    assert_eq!(s.list(router.clone()).await["items"], json!([]));
    let reason: Option<String> = sqlx::query_scalar("SELECT reason FROM application_deletions")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(reason.as_deref(), Some("잘못 고름"));
    assert_eq!(delete_with(router, &uri, None).await, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn br_d1_selected_application_is_not_deletable() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let staff_id: i64 = sqlx::query_scalar("SELECT id FROM staff")
        .fetch_one(&db)
        .await
        .unwrap();
    let id = insert_application(&db, s.member_id, s.yoga_basic, "selected", staff_id)
        .await
        .unwrap();

    let status = delete_with(router, &format!("/api/applications/{id}"), None).await;

    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn read_only_cannot_delete() {
    let (_dir, db, router) = app_as("read_only").await;
    let s = setup(&db).await;
    let staff_id: i64 = sqlx::query_scalar("SELECT id FROM staff")
        .fetch_one(&db)
        .await
        .unwrap();
    let id = insert_application(&db, s.member_id, s.yoga_basic, "submitted", staff_id)
        .await
        .unwrap();

    let status = delete_with(router, &format!("/api/applications/{id}"), None).await;

    assert_eq!(status, StatusCode::FORBIDDEN);
}

fn priority_uri(application_id: i64) -> String {
    format!("/api/applications/{application_id}/priority-reasons")
}

fn reason_ids(ids: &[i64]) -> String {
    json!({ "reasonIds": ids }).to_string()
}

#[tokio::test]
async fn br_s12_submits_with_priorities_and_lists_them() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let leader = insert_priority_reason(&db, "반장").await.unwrap();
    let veteran = insert_priority_reason(&db, "국가유공자").await.unwrap();

    let response = post(
        router.clone(),
        &s.uri(),
        &s.body_with_priorities(s.yoga_basic, &[veteran, leader]),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let list = s.list(router).await;
    let mut want = [leader, veteran];
    want.sort_unstable();
    assert_eq!(list["items"][0]["priorityReasonIds"], json!(want));
}

#[tokio::test]
async fn br_s12_temp_staff_cannot_attach_priority() {
    let (_dir, db, router) = app_as("temp_staff").await;
    let s = setup(&db).await;
    let leader = insert_priority_reason(&db, "반장").await.unwrap();

    let with_reason = post(
        router.clone(),
        &s.uri(),
        &s.body_with_priorities(s.yoga_basic, &[leader]),
    )
    .await;
    let without = post(
        router.clone(),
        &s.uri(),
        &s.body_with_priorities(s.yoga_basic, &[]),
    )
    .await;
    let id = json_body(without).await["items"][0]["id"].as_i64().unwrap();
    let changed = put(router, &priority_uri(id), &reason_ids(&[leader])).await;

    assert_eq!(with_reason.status(), StatusCode::FORBIDDEN);
    assert_eq!(changed.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn br_s13_changes_priorities_of_existing_application() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let leader = insert_priority_reason(&db, "반장").await.unwrap();
    let response = post(router.clone(), &s.uri(), &s.body(&[s.yoga_basic], None)).await;
    let id = json_body(response).await["items"][0]["id"]
        .as_i64()
        .unwrap();

    let attached = put(router.clone(), &priority_uri(id), &reason_ids(&[leader])).await;

    assert_eq!(attached.status(), StatusCode::OK);
    assert_eq!(
        json_body(attached).await,
        json!({ "lotteryCancelled": false })
    );
    assert_eq!(
        s.list(router.clone()).await["items"][0]["priorityReasonIds"],
        json!([leader])
    );

    let removed = put(router.clone(), &priority_uri(id), &reason_ids(&[])).await;

    assert_eq!(removed.status(), StatusCode::OK);
    assert_eq!(
        s.list(router).await["items"][0]["priorityReasonIds"],
        json!([])
    );
}

#[tokio::test]
async fn br_s13_unknown_reason_and_application_are_refused() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    let response = post(router.clone(), &s.uri(), &s.body(&[s.yoga_basic], None)).await;
    let id = json_body(response).await["items"][0]["id"]
        .as_i64()
        .unwrap();

    let unknown_reason = put(router.clone(), &priority_uri(id), &reason_ids(&[999])).await;
    let unknown_application = put(router, &priority_uri(999), &reason_ids(&[])).await;

    assert_eq!(unknown_reason.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        json_body(unknown_reason).await["fields"][0]["field"],
        "reasonIds"
    );
    assert_eq!(
        json_body(unknown_application).await["code"],
        "APPLICATION_NOT_FOUND"
    );
}

/// 정원 2명, 신청 3명으로 추첨하고 마감한 강좌. 새 회원 하나가 추가 신청할 주소와 본문.
async fn closed_course(db: &SqlitePool) -> (DrawnCourse, String, String) {
    let course = insert_drawn_course(db, 2, 3, true).await;
    let member_id = insert_member(db, "10001").await.unwrap();
    let uri = format!("/api/terms/{}/applications", course.term_id);
    let body = json!({
        "memberId": member_id,
        "courseIds": [course.course_id],
        "overrideReason": null,
        "priorities": [],
    })
    .to_string();
    (course, uri, body)
}

#[tokio::test]
async fn br_x2_additional_application_tells_its_outcome() {
    let (_dir, db, router) = app().await;
    let (course, uri, body) = closed_course(&db).await;

    let response = post(router, &uri, &body).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let item = json_body(response).await["items"][0].clone();
    assert_eq!(item["courseId"], course.course_id);
    // 대기 1번 다음
    assert_eq!(
        item["additional"],
        json!({ "kind": "waitlisted", "waitlistNumber": 2 })
    );
}

#[tokio::test]
async fn br_x1_ended_term_takes_no_additional_application() {
    let (_dir, db, router) = app().await;
    let (_course, uri, body) = closed_course(&db).await;
    sqlx::query("UPDATE terms SET starts_on = '2020-03-02', ends_on = '2020-06-30'")
        .execute(&db)
        .await
        .unwrap();

    let response = post(router, &uri, &body).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "TERM_ENDED");
    assert_eq!(body["rule"], "BR-X1");
}

#[tokio::test]
async fn nul_char_in_override_reason_is_invalid_input() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;

    let response = post(
        router.clone(),
        &s.uri(),
        &s.body(&[s.yoga_basic], Some("\0사유")),
    )
    .await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = json_body(response).await;
    assert_eq!(body["fields"].as_array().unwrap().len(), 1);
    assert_eq!(body["fields"][0]["field"], "overrideReason");
    assert_eq!(s.list(router).await["items"], json!([]));
}

#[tokio::test]
async fn nul_char_in_deletion_reason_is_invalid_input_and_keeps_application() {
    let (_dir, db, router) = app_as("temp_staff").await;
    let s = setup(&db).await;
    let response = post(router.clone(), &s.uri(), &s.body(&[s.yoga_basic], None)).await;
    let id = json_body(response).await["items"][0]["id"]
        .as_i64()
        .unwrap();
    let uri = format!("/api/applications/{id}");
    let body = json!({ "reason": "잘못\0고름" }).to_string();

    let response = delete_with_body(router.clone(), &uri, &body).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(json_body(response).await["fields"][0]["field"], "reason");
    assert_eq!(s.list(router).await["items"].as_array().unwrap().len(), 1);
}
