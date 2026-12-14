//! 새 학기 준비(학기와 가져온 강좌를 함께) 테스트 (BR-T7).

use axum::Router;
use axum::http::{StatusCode, header};
use baeum_domain::{NewTerm, TermInput};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use time::macros::{date, datetime};

use crate::features::courses::error::{CourseChoiceError, TermSetupError};
use crate::features::courses::repository::{CourseCopy, setup_term};
use crate::features::terms::repository::TermSettings;
use crate::test_support::data::insert_drawn_course;
use crate::test_support::http::{
    app, app_as, create, create_room, create_subject, create_term, get, json_body, next_change,
    open_changes, post,
};

const URI: &str = "/api/term-setups";

/// 지난 학기(2027년 1학기)와 강좌 둘. 요가 초급(101번)은 수업 시간 두 줄(하나는 강의실 있음), 요가 중급(102번)은 한 줄.
struct Source {
    term_id: i64,
    basic: i64,
    middle: i64,
}

async fn source(router: &Router) -> Source {
    let term_id = create_term(router.clone()).await;
    let yoga = create_subject(router.clone(), "요가").await;
    let room = create_room(router.clone()).await;
    let course = |number: i64, level: &str, capacity: i64, schedules: Value| {
        json!({
            "number": number,
            "subjectId": yoga,
            "level": level,
            "section": null,
            "capacity": capacity,
            "schedules": schedules,
        })
        .to_string()
    };
    let uri = format!("/api/terms/{term_id}/courses");
    let basic = course(
        101,
        "초급",
        20,
        json!([
            { "weekday": 1, "start": "10:00", "end": "11:00", "roomId": room },
            { "weekday": 3, "start": "10:00", "end": "11:00", "roomId": null },
        ]),
    );
    let middle = course(
        102,
        "중급",
        15,
        json!([{ "weekday": 2, "start": "14:00", "end": "15:30", "roomId": null }]),
    );
    Source {
        term_id,
        basic: create(router.clone(), &uri, &basic).await,
        middle: create(router.clone(), &uri, &middle).await,
    }
}

fn body(name: &str, from_term_id: Option<i64>, course_ids: &[i64]) -> String {
    json!({
        "name": name,
        "startsOn": "2027-09-01",
        "endsOn": "2027-12-20",
        "confirmationRequired": true,
        "fromTermId": from_term_id,
        "courseIds": course_ids,
    })
    .to_string()
}

async fn courses_of(router: Router, term_id: i64) -> Vec<Value> {
    let uri = format!("/api/terms/{term_id}/courses");
    json_body(get(router, &uri).await).await["items"]
        .as_array()
        .unwrap()
        .clone()
}

/// 강좌에서 id와 학기를 뺀 내용. 복사한 강좌와 원래 강좌를 비교한다.
fn content(course: &Value) -> Value {
    let mut course = course.clone();
    let fields = course.as_object_mut().unwrap();
    fields.remove("id");
    fields.remove("termId");
    course
}

async fn terms(db: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM terms")
        .fetch_one(db)
        .await
        .unwrap()
}

async fn courses(db: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM courses")
        .fetch_one(db)
        .await
        .unwrap()
}

#[tokio::test]
async fn br_t7_copies_chosen_courses_with_schedules() {
    let (_dir, _db, router) = app().await;
    let s = source(&router).await;

    let response = post(
        router.clone(),
        URI,
        &body("2027년 2학기", Some(s.term_id), &[s.basic]),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let location = response.headers()[header::LOCATION]
        .to_str()
        .unwrap()
        .to_owned();
    let body = json_body(response).await;
    let term_id = body["termId"].as_i64().unwrap();
    assert_eq!(location, format!("/api/terms/{term_id}"));
    assert_eq!(body["courseCount"], 1);

    let term = json_body(get(router.clone(), &location).await).await;
    assert_eq!(term["name"], "2027년 2학기");
    assert_eq!(term["confirmationRequired"], true);
    let copied = courses_of(router.clone(), term_id).await;
    let original = courses_of(router, s.term_id).await;
    assert_eq!(copied.len(), 1);
    assert_ne!(copied[0]["id"], s.basic);
    // 강좌 번호, 과목, 수준, 반, 정원, 수업 시간(강의실 포함)이 같다
    assert_eq!(content(&copied[0]), content(&original[0]));
    assert_eq!(original[1]["id"], s.middle);
}

#[tokio::test]
async fn br_t7_copies_open_course_without_capacity() {
    let (_dir, _db, router) = app().await;
    let s = source(&router).await;
    let tennis = create_subject(router.clone(), "탁구").await;
    let open = json!({
        "subjectId": tennis,
        "level": null,
        "section": null,
        "takesApplications": false,
        "capacity": null,
        "schedules": [{ "weekday": 2, "start": "15:00", "end": "17:00", "roomId": null }],
    })
    .to_string();
    let open_id = create(
        router.clone(),
        &format!("/api/terms/{}/courses", s.term_id),
        &open,
    )
    .await;

    let response = post(
        router.clone(),
        URI,
        &body("2027년 2학기", Some(s.term_id), &[open_id]),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let term_id = json_body(response).await["termId"].as_i64().unwrap();
    let copied = courses_of(router, term_id).await;
    assert_eq!(copied[0]["takesApplications"], false);
    assert_eq!(copied[0]["capacity"], Value::Null);
}

#[tokio::test]
async fn br_t7_does_not_copy_applications_lottery_or_closing() {
    let (_dir, db, router) = app().await;
    // 신청 3명, 추첨하고 마감한 강좌
    let drawn = insert_drawn_course(&db, 2, 3, true).await;

    let response = post(
        router.clone(),
        URI,
        &body("2027년 2학기", Some(drawn.term_id), &[drawn.course_id]),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let term_id = json_body(response).await["termId"].as_i64().unwrap();
    let copied = courses_of(router, term_id).await[0]["id"].as_i64().unwrap();
    let count = async |sql: &'static str| -> i64 {
        sqlx::query_scalar(sql)
            .bind(copied)
            .fetch_one(&db)
            .await
            .unwrap()
    };
    assert_eq!(
        count("SELECT COUNT(*) FROM applications WHERE course_id = ?").await,
        0
    );
    assert_eq!(
        count("SELECT COUNT(*) FROM lottery_runs WHERE course_id = ?").await,
        0
    );
    assert_eq!(
        count("SELECT COUNT(*) FROM selection_closures WHERE course_id = ?").await,
        0
    );
}

#[tokio::test]
async fn br_t7_makes_term_only_without_chosen_courses() {
    let (_dir, db, router) = app().await;
    let s = source(&router).await;

    // 가져올 학기를 고르지 않은 경우와 골랐지만 강좌를 모두 뺀 경우
    let none = post(router.clone(), URI, &body("2027년 2학기", None, &[])).await;
    let emptied = post(
        router.clone(),
        URI,
        &body("2027년 3학기", Some(s.term_id), &[]),
    )
    .await;

    for response in [none, emptied] {
        assert_eq!(response.status(), StatusCode::CREATED);
        let body = json_body(response).await;
        assert_eq!(body["courseCount"], 0);
        let term_id = body["termId"].as_i64().unwrap();
        assert!(courses_of(router.clone(), term_id).await.is_empty());
    }
    assert_eq!(terms(&db).await, 3);
}

#[tokio::test]
async fn br_t7_term_and_course_input_errors_come_together() {
    let (_dir, db, router) = app().await;
    let s = source(&router).await;

    let response = post(
        router,
        URI,
        &body(" ", Some(s.term_id), &[s.basic, s.basic, 999]),
    )
    .await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let fields: Vec<Value> = json_body(response).await["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].clone())
        .collect();
    assert_eq!(
        fields,
        [json!("name"), json!("courseIds"), json!("courseIds")]
    );
    assert_eq!(terms(&db).await, 1);
}

#[tokio::test]
async fn br_t7_courses_without_source_term_are_refused() {
    let (_dir, db, router) = app().await;
    let s = source(&router).await;

    let response = post(router, URI, &body("2027년 2학기", None, &[s.basic])).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = json_body(response).await;
    assert_eq!(body["fields"][0]["field"], "courseIds");
    assert_eq!(terms(&db).await, 1);
}

#[tokio::test]
async fn br_t1_duplicate_name_saves_no_course() {
    let (_dir, db, router) = app().await;
    let s = source(&router).await;

    // 지난 학기와 같은 이름
    let response = post(
        router,
        URI,
        &body("2027년 1학기", Some(s.term_id), &[s.basic, s.middle]),
    )
    .await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(response).await["code"], "DUPLICATE_TERM_NAME");
    assert_eq!(terms(&db).await, 1);
    assert_eq!(courses(&db).await, 2);
}

#[tokio::test]
async fn unknown_source_term_saves_nothing() {
    let (_dir, db, router) = app().await;

    let response = post(router, URI, &body("2027년 2학기", Some(999), &[1])).await;

    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(response).await["code"], "TERM_NOT_FOUND");
    assert_eq!(terms(&db).await, 0);
}

#[tokio::test]
async fn br_t7_course_gone_meanwhile_rolls_back_term() {
    let (_dir, db, router) = app().await;
    let s = source(&router).await;
    let term = NewTerm::parse(TermInput {
        name: "2027년 2학기",
        starts_on: Some(date!(2027 - 09 - 01)),
        ends_on: Some(date!(2027 - 12 - 20)),
    })
    .unwrap();
    // 확인한 뒤 저장하기 전에 다른 직원이 중급을 지웠다
    let gone = s.middle + 100;

    let error = setup_term(
        &db,
        &term,
        TermSettings::default(),
        Some(CourseCopy {
            from_term_id: s.term_id,
            course_ids: &[s.basic, gone],
        }),
        datetime!(2026-12-01 01:02:03 UTC),
    )
    .await
    .unwrap_err();

    assert!(
        matches!(error, TermSetupError::Course(CourseChoiceError::NotInTerm)),
        "{error}"
    );
    assert_eq!(terms(&db).await, 1);
    assert_eq!(courses(&db).await, 2);
}

#[tokio::test]
async fn temp_staff_cannot_set_up_term() {
    let (_dir, db, router) = app_as("temp_staff").await;

    let response = post(router, URI, &body("2027년 2학기", None, &[])).await;

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert_eq!(terms(&db).await, 0);
}

#[tokio::test]
async fn announces_term_and_course_changes() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    let response = post(router, URI, &body("2027년 2학기", None, &[])).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    assert_eq!(next_change(&mut stream).await.as_deref(), Some(r#""term""#));
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""course""#)
    );
}

#[tokio::test]
async fn br_a1_a3_term_setup_saves_application_rules() {
    let (_dir, _db, router) = app().await;
    let body = json!({
        "name": "2027년 2학기",
        "startsOn": "2027-09-01",
        "endsOn": "2027-12-20",
        "sameSubjectRule": false,
        "maxApplications": 2,
        "fromTermId": null,
        "courseIds": [],
    });

    let response = post(router.clone(), URI, &body.to_string()).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let term_id = json_body(response).await["termId"].as_i64().unwrap();
    let term = json_body(get(router, &format!("/api/terms/{term_id}")).await).await;
    assert_eq!(term["timeOverlapRule"], true);
    assert_eq!(term["sameSubjectRule"], false);
    assert_eq!(term["maxApplications"], 2);
}
