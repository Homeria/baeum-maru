//! 학기 설정에 따른 신청 규칙 테스트 (BR-A1~A3).

use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::db::test_support::{
    insert_course, insert_member, insert_schedule, insert_subject, insert_term,
};
use crate::server::test_support::{app, get, json_body, post};

/// 학기, 회원과 강좌 셋. 요가 초급(월 10시), 요가 중급(화 10시), 한글교실(월 10시).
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
}

/// 학기의 신청 규칙을 정한다.
async fn set_rules(db: &SqlitePool, time_overlap: bool, same_subject: bool, max: Option<i64>) {
    sqlx::query(
        "UPDATE terms SET time_overlap_rule = ?, same_subject_rule = ?, max_applications = ?",
    )
    .bind(time_overlap)
    .bind(same_subject)
    .bind(max)
    .execute(db)
    .await
    .unwrap();
}

async fn applications(db: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM applications")
        .fetch_one(db)
        .await
        .unwrap()
}

#[tokio::test]
async fn br_a1_turned_off_takes_overlapping_courses() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    set_rules(&db, false, true, None).await;

    // 둘 다 월 10시
    let response = post(router, &s.uri(), &s.body(&[s.yoga_basic, s.hangul], None)).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    assert_eq!(applications(&db).await, 2);
}

#[tokio::test]
async fn br_a2_turned_off_takes_same_subject() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    set_rules(&db, true, false, None).await;

    let response = post(
        router,
        &s.uri(),
        &s.body(&[s.yoga_basic, s.yoga_middle], None),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    assert_eq!(applications(&db).await, 2);
}

#[tokio::test]
async fn br_a3_course_past_the_limit_is_rules_broken_without_other_course() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    set_rules(&db, true, false, Some(1)).await;

    let response = post(
        router,
        &s.uri(),
        &s.body(&[s.yoga_basic, s.yoga_middle], None),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "RULES_BROKEN");
    assert_eq!(
        body["violations"],
        json!([{
            "courseId": s.yoga_middle,
            "rule": "max_applications",
            "otherCourseId": null,
            "canOverride": true,
        }])
    );
    assert_eq!(applications(&db).await, 0);
}

#[tokio::test]
async fn br_a3_is_broken_again_when_already_at_the_limit() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    set_rules(&db, true, false, Some(1)).await;
    let first = post(router.clone(), &s.uri(), &s.body(&[s.yoga_basic], None)).await;
    assert_eq!(first.status(), StatusCode::CREATED);

    let second = post(router, &s.uri(), &s.body(&[s.yoga_middle], None)).await;

    assert_eq!(second.status(), StatusCode::CONFLICT);
    assert_eq!(
        json_body(second).await["violations"][0]["rule"],
        "max_applications"
    );
}

#[tokio::test]
async fn br_a6_reason_takes_course_past_the_limit_and_records_it() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    set_rules(&db, true, false, Some(1)).await;

    let response = post(
        router.clone(),
        &s.uri(),
        &s.body(&[s.yoga_basic, s.yoga_middle], Some("강사 허락")),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let uri = format!("{}?memberId={}", s.uri(), s.member_id);
    let list = json_body(get(router, &uri).await).await;
    let rules_of = |course_id: i64| -> Value {
        list["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|item| item["courseId"] == course_id)
            .unwrap()["overriddenRules"]
            .clone()
    };
    assert_eq!(rules_of(s.yoga_basic), json!([]));
    assert_eq!(rules_of(s.yoga_middle), json!(["max_applications"]));
}

#[tokio::test]
async fn br_a3_intake_follows_term_rules() {
    let (_dir, db, router) = app().await;
    let s = setup(&db).await;
    set_rules(&db, true, false, Some(1)).await;
    let body = json!({
        "memberNo": "20001",
        "name": "새회원",
        "phoneNumber": "010-0000-0002",
        "birthDate": null,
        "gender": null,
        "courseIds": [s.yoga_basic, s.yoga_middle],
        "overrideReason": null,
        "priorities": [],
    });

    let uri = format!("/api/terms/{}/intakes", s.term_id);
    let response = post(router, &uri, &body.to_string()).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    assert_eq!(
        json_body(response).await["violations"][0]["rule"],
        "max_applications"
    );
    let members: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM members")
        .fetch_one(&db)
        .await
        .unwrap();
    // 처음 회원 한 명만
    assert_eq!(members, 1);
}
