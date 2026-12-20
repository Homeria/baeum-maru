//! 강좌 요청 처리 테스트.

use axum::Router;
use axum::http::StatusCode;
use serde_json::{Value, json};

use crate::test_support::data::{insert_application, insert_member};
use crate::test_support::http::{
    app, create, create_room, create_subject, create_term, delete, get, json_body, patch, post,
};

/// 학기 하나, 과목 하나(요가), 강의실 하나를 API로 넣어 둔다. (학기 id, 과목 id, 강의실 id)
async fn setup(router: &Router) -> (i64, i64, i64) {
    let term_id = create_term(router.clone()).await;
    let subject_id = create_subject(router.clone(), "요가").await;
    let room_id = create_room(router.clone()).await;
    (term_id, subject_id, room_id)
}

fn course(subject_id: Value, schedules: Value) -> String {
    json!({
        "subjectId": subject_id,
        "level": "초급",
        "section": null,
        "capacity": 20,
        "schedules": schedules,
    })
    .to_string()
}

fn courses_uri(term_id: i64) -> String {
    format!("/api/terms/{term_id}/courses")
}

fn field_names(body: &Value) -> Vec<&str> {
    body["fields"]
        .as_array()
        .unwrap()
        .iter()
        .map(|field| field["field"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn creates_and_lists_course() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, room_id) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([
            { "weekday": 3, "start": "10:00", "end": "11:00", "roomId": null },
            { "weekday": 1, "start": "10:00", "end": "11:00", "roomId": room_id },
        ]),
    );

    let response = post(router.clone(), &courses_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let id = json_body(response).await["id"].clone();
    let list = json_body(get(router, &courses_uri(term_id)).await).await;
    assert_eq!(
        list,
        json!({ "items": [{
            "id": id,
            "termId": term_id,
            "number": null,
            "subjectId": subject_id,
            "subjectName": "요가",
            "level": "초급",
            "section": null,
            "takesApplications": true,
            "capacity": 20,
            "instructorId": null,
            "instructorName": null,
            "schedules": [
                { "weekday": 1, "start": "10:00", "end": "11:00",
                  "room": { "id": room_id, "building": "본관", "name": "201호" } },
                { "weekday": 3, "start": "10:00", "end": "11:00", "room": null },
            ]
        }]})
    );
}

#[tokio::test]
async fn invalid_fields_are_field_errors() {
    let (_dir, _db, router) = app().await;
    let (term_id, _, _) = setup(&router).await;
    let body = json!({
        "number": 0,
        "subjectId": null,
        "level": null,
        "section": null,
        "capacity": 0,
        "schedules": [{ "weekday": 1, "start": "11:00", "end": "10:00", "roomId": null }],
    })
    .to_string();

    let response = post(router, &courses_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = json_body(response).await;
    assert_eq!(
        field_names(&body),
        ["number", "subjectId", "capacity", "schedules"]
    );
    assert_eq!(
        body["fields"][3]["message"],
        "1번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다"
    );
}

#[tokio::test]
async fn weekday_out_of_range_is_malformed() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([{ "weekday": 8, "start": "10:00", "end": "11:00", "roomId": null }]),
    );

    let response = post(router, &courses_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn missing_subject_and_room_are_field_errors() {
    let (_dir, _db, router) = app().await;
    let (term_id, _, room_id) = setup(&router).await;
    let body = course(
        json!(999),
        json!([
            { "weekday": 1, "start": "10:00", "end": "11:00", "roomId": room_id },
            { "weekday": 3, "start": "10:00", "end": "11:00", "roomId": 998 },
        ]),
    );

    let response = post(router, &courses_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = json_body(response).await;
    assert_eq!(field_names(&body), ["subjectId", "schedules"]);
    assert_eq!(
        body["fields"][1]["message"],
        "2번째 수업 시간: 목록에 없는 강의실입니다. 다시 골라 주세요"
    );
}

#[tokio::test]
async fn unknown_term_is_not_found() {
    let (_dir, _db, router) = app().await;
    let (_, subject_id, _) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
    );

    let response = get(router.clone(), &courses_uri(999)).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(response).await["code"], "TERM_NOT_FOUND");
    let response = post(router, &courses_uri(999), &body).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn br_t3_duplicate_course_is_conflict() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
    );
    post(router.clone(), &courses_uri(term_id), &body).await;

    let response = post(router, &courses_uri(term_id), &body).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "DUPLICATE_COURSE");
    assert_eq!(body["rule"], "BR-T3");
}

/// `course`에 강좌 번호와 반을 넣는다. 반이 다르면 BR-T3에 걸리지 않는다.
fn numbered(subject_id: i64, number: Value, section: &str) -> String {
    json!({
        "number": number,
        "subjectId": subject_id,
        "level": null,
        "section": section,
        "capacity": 20,
        "schedules": [{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }],
    })
    .to_string()
}

#[tokio::test]
async fn br_t8_same_number_in_term_is_conflict() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let first = create(
        router.clone(),
        &courses_uri(term_id),
        &numbered(subject_id, json!(101), "1반"),
    )
    .await;
    let second = create(
        router.clone(),
        &courses_uri(term_id),
        &numbered(subject_id, json!(102), "2반"),
    )
    .await;

    let response = post(
        router.clone(),
        &courses_uri(term_id),
        &numbered(subject_id, json!(101), "3반"),
    )
    .await;
    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "DUPLICATE_COURSE_NUMBER");
    assert_eq!(body["rule"], "BR-T8");

    // 고칠 때도 다른 강좌의 번호는 쓸 수 없다
    let second_uri = format!("/api/courses/{second}");
    let response = patch(
        router.clone(),
        &second_uri,
        &numbered(subject_id, json!(101), "2반"),
    )
    .await;
    assert_eq!(response.status(), StatusCode::CONFLICT);

    // 자기 번호를 그대로 두고 고치는 것은 된다
    let first_uri = format!("/api/courses/{first}");
    let response = patch(
        router.clone(),
        &first_uri,
        &numbered(subject_id, json!(101), "1반"),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json_body(response).await["number"], 101);

    // 다른 학기에는 같은 번호를 쓸 수 있다
    let other_term =
        json!({ "name": "2027년 2학기", "startsOn": "2027-09-01", "endsOn": "2027-12-31" });
    let other_term_id = create(router.clone(), "/api/terms", &other_term.to_string()).await;
    let response = post(
        router,
        &courses_uri(other_term_id),
        &numbered(subject_id, json!(101), "1반"),
    )
    .await;
    assert_eq!(response.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn br_t8_number_can_be_left_out_or_cleared() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    // 번호 없는 강좌는 여럿이어도 된다
    for section in ["1반", "2반"] {
        let response = post(
            router.clone(),
            &courses_uri(term_id),
            &numbered(subject_id, json!(null), section),
        )
        .await;
        assert_eq!(response.status(), StatusCode::CREATED);
    }
    let id = create(
        router.clone(),
        &courses_uri(term_id),
        &numbered(subject_id, json!(101), "3반"),
    )
    .await;

    // 고칠 때 번호 칸을 빼면 번호를 비운다
    let uri = format!("/api/courses/{id}");
    let response = patch(
        router,
        &uri,
        &course(
            json!(subject_id),
            json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
        ),
    )
    .await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json_body(response).await["number"], Value::Null);
}

#[tokio::test]
async fn gets_updates_and_deletes_course() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
    );
    let id = create(router.clone(), &courses_uri(term_id), &body).await;
    let uri = format!("/api/courses/{id}");

    let changed = course(
        json!(subject_id),
        json!([{ "weekday": 5, "start": "14:00", "end": "15:30", "roomId": null }]),
    );
    let response = patch(router.clone(), &uri, &changed).await;

    assert_eq!(response.status(), StatusCode::OK);
    let read = json_body(get(router.clone(), &uri).await).await;
    assert_eq!(
        read["schedules"],
        json!([{ "weekday": 5, "start": "14:00", "end": "15:30", "room": null }])
    );
    assert_eq!(
        delete(router.clone(), &uri).await.status(),
        StatusCode::NO_CONTENT
    );
    let response = get(router.clone(), &uri).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(response).await["code"], "COURSE_NOT_FOUND");
    assert_eq!(
        patch(router.clone(), &uri, &changed).await.status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(delete(router, &uri).await.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn br_t6_course_with_application_is_conflict() {
    let (_dir, db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
    );
    let id = create(router.clone(), &courses_uri(term_id), &body).await;
    let member_id = insert_member(&db, "00001").await.unwrap();
    let staff_id: i64 = sqlx::query_scalar("SELECT id FROM staff")
        .fetch_one(&db)
        .await
        .unwrap();
    insert_application(&db, member_id, id, "submitted", staff_id)
        .await
        .unwrap();

    let response = delete(router.clone(), &format!("/api/courses/{id}")).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "COURSE_IN_USE");
    assert_eq!(body["rule"], "BR-T6");
    let still = get(router, &format!("/api/courses/{id}")).await;
    assert_eq!(still.status(), StatusCode::OK);
}

/// 신청을 받지 않는 자유 수강 강좌 요청. 정원은 `capacity`로 따로 정한다.
fn open_course(subject_id: i64, capacity: Value) -> String {
    json!({
        "subjectId": subject_id,
        "level": null,
        "section": null,
        "takesApplications": false,
        "capacity": capacity,
        "schedules": [{ "weekday": 2, "start": "15:00", "end": "17:00", "roomId": null }],
    })
    .to_string()
}

#[tokio::test]
async fn br_t9_open_course_has_no_capacity() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;

    let id = create(
        router.clone(),
        &courses_uri(term_id),
        &open_course(subject_id, json!(null)),
    )
    .await;

    let read = json_body(get(router.clone(), &format!("/api/courses/{id}")).await).await;
    assert_eq!(read["takesApplications"], false);
    assert_eq!(read["capacity"], Value::Null);
    // 자유 수강 강좌에 정원을 넣으면 거절한다
    let response = post(
        router,
        &courses_uri(term_id),
        &open_course(subject_id, json!(20)),
    )
    .await;
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(field_names(&json_body(response).await), ["capacity"]);
}

#[tokio::test]
async fn br_t9_course_can_switch_while_it_has_no_application() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let id = create(
        router.clone(),
        &courses_uri(term_id),
        &open_course(subject_id, json!(null)),
    )
    .await;
    let uri = format!("/api/courses/{id}");
    let taking = course(
        json!(subject_id),
        json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
    );

    let response = patch(router.clone(), &uri, &taking).await;
    assert_eq!(response.status(), StatusCode::OK);
    let read = json_body(response).await;
    assert_eq!(read["takesApplications"], true);
    assert_eq!(read["capacity"], 20);

    let response = patch(router, &uri, &open_course(subject_id, json!(null))).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json_body(response).await["capacity"], Value::Null);
}

#[tokio::test]
async fn br_t9_course_with_application_cannot_become_open() {
    let (_dir, db, router) = app().await;
    let (term_id, subject_id, _) = setup(&router).await;
    let body = course(
        json!(subject_id),
        json!([{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": null }]),
    );
    let id = create(router.clone(), &courses_uri(term_id), &body).await;
    let member_id = insert_member(&db, "00001").await.unwrap();
    let staff_id: i64 = sqlx::query_scalar("SELECT id FROM staff")
        .fetch_one(&db)
        .await
        .unwrap();
    insert_application(&db, member_id, id, "submitted", staff_id)
        .await
        .unwrap();
    let uri = format!("/api/courses/{id}");

    let response = patch(router.clone(), &uri, &open_course(subject_id, json!(null))).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let body = json_body(response).await;
    assert_eq!(body["code"], "COURSE_IN_USE");
    assert_eq!(body["rule"], "BR-T9");
    let still = json_body(get(router, &uri).await).await;
    assert_eq!(still["takesApplications"], true);
}

#[tokio::test]
async fn nul_char_error_is_attached_to_its_own_field() {
    let (_dir, _db, router) = app().await;
    let (term_id, subject_id, room_id) = setup(&router).await;

    for (level, section, field) in [("초\0급", "A", "level"), ("초급", "A\0", "section")] {
        let body = json!({
            "subjectId": subject_id,
            "level": level,
            "section": section,
            "capacity": 20,
            "schedules": [{ "weekday": 1, "start": "10:00", "end": "11:00", "roomId": room_id }],
        })
        .to_string();

        let response = post(router.clone(), &courses_uri(term_id), &body).await;

        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(field_names(&json_body(response).await), [field]);
    }
}
