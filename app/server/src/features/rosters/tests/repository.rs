//! 결과 명단 SQL 테스트.

use baeum_domain::{LotterySeed, MaskChar, RosterChoice, RosterKind};
use baeum_domain::{RosterColumn, RosterSpec};
use time::Weekday;
use time::macros::datetime;

use crate::features::lotteries::service as lotteries;
use crate::features::rosters::repository::*;
use crate::features::selection_results::service::changes as selection_changes;
use crate::infra::db::open_temp;
use crate::test_support::data::{
    insert_application, insert_course, insert_drawn_course, insert_member, insert_room,
    insert_schedule, insert_subject,
};

#[tokio::test]
async fn br_p1_reads_only_closed_courses_with_member_details() {
    let (_dir, pool) = open_temp().await;
    let drawn = insert_drawn_course(&pool, 2, 5, true).await;
    let subject_id = insert_subject(&pool, "서예", "서예", None).await.unwrap();
    insert_course(&pool, drawn.term_id, subject_id, Some("초급"), None)
        .await
        .unwrap();

    let roster = term_roster(&pool, drawn.term_id).await.unwrap();

    assert_eq!(roster.len(), 1);
    let course = &roster[0];
    assert_eq!(course.course_id, drawn.course_id);
    assert_eq!(course.name, "요가");
    assert_eq!(course.capacity.value(), 2);
    let results: Vec<(RosterResult, Option<usize>)> = course
        .entries
        .iter()
        .map(|entry| (entry.result, entry.waitlist_number))
        .collect();
    assert_eq!(
        results,
        [
            (RosterResult::Selected, None),
            (RosterResult::Selected, None),
            (RosterResult::Waitlisted, Some(1)),
            (RosterResult::Waitlisted, Some(2)),
            (RosterResult::Waitlisted, Some(3)),
        ]
    );
    assert!(
        course.entries[0]
            .member
            .phone_number
            .expose()
            .starts_with("010")
    );
}

#[tokio::test]
async fn br_t8_courses_follow_course_number() {
    let (_dir, pool) = open_temp().await;
    let drawn = insert_drawn_course(&pool, 2, 5, true).await;
    let subject_id = insert_subject(&pool, "서예", "서예", None).await.unwrap();
    let calligraphy_id = insert_course(&pool, drawn.term_id, subject_id, None, None)
        .await
        .unwrap();
    // 서예도 한 명이 신청해 추첨하고 마감했다. 이름순이면 서예가 먼저지만 번호는 요가가 앞선다
    let member_id = insert_member(&pool, "90001").await.unwrap();
    insert_application(
        &pool,
        member_id,
        calligraphy_id,
        "submitted",
        drawn.staff_id,
    )
    .await
    .unwrap();
    let now = datetime!(2026-11-22 01:02:03 UTC);
    lotteries::run(
        &pool,
        calligraphy_id,
        drawn.staff_id,
        LotterySeed::new(7),
        now,
    )
    .await
    .unwrap();
    lotteries::close(&pool, calligraphy_id, drawn.staff_id, now)
        .await
        .unwrap();
    for (course_id, number) in [(drawn.course_id, 1), (calligraphy_id, 2)] {
        sqlx::query("UPDATE courses SET number = ? WHERE id = ?")
            .bind(number)
            .bind(course_id)
            .execute(&pool)
            .await
            .unwrap();
    }

    let roster = term_roster(&pool, drawn.term_id).await.unwrap();

    let names: Vec<&str> = roster.iter().map(|course| course.name.as_str()).collect();
    assert_eq!(names, ["요가", "서예"]);
}

#[tokio::test]
async fn br_p2_withdrawn_comes_last_without_number() {
    let (_dir, pool) = open_temp().await;
    let drawn = insert_drawn_course(&pool, 2, 5, true).await;
    let now = datetime!(2026-11-23 01:00:00 UTC);
    let first_waiting = term_roster(&pool, drawn.term_id).await.unwrap()[0].entries[2]
        .member
        .member_id;
    let application_id: i64 =
        sqlx::query_scalar("SELECT id FROM applications WHERE member_id = ? AND course_id = ?")
            .bind(first_waiting)
            .bind(drawn.course_id)
            .fetch_one(&pool)
            .await
            .unwrap();
    selection_changes::withdraw(&pool, application_id, None, drawn.staff_id, now)
        .await
        .unwrap();

    let roster = term_roster(&pool, drawn.term_id).await.unwrap();

    let last = roster[0].entries.last().unwrap();
    assert_eq!(last.result, RosterResult::Withdrawn);
    assert_eq!(last.member.member_id, first_waiting);
    assert_eq!(last.waitlist_number, None);
    let numbers: Vec<Option<usize>> = roster[0]
        .entries
        .iter()
        .filter(|entry| entry.result == RosterResult::Waitlisted)
        .map(|entry| entry.waitlist_number)
        .collect();
    assert_eq!(numbers, [Some(2), Some(3)]);
}

#[tokio::test]
async fn br_p12_reads_instructor_schedules_and_confirmed() {
    let (_dir, pool) = open_temp().await;
    let drawn = insert_drawn_course(&pool, 2, 5, true).await;
    let instructor_id: i64 = sqlx::query_scalar(
        "INSERT INTO instructors (name, phone, memo, created_at, updated_at)
         VALUES ('김강사', '01000009001', '메모', '2026-11-01', '2026-11-01') RETURNING id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    sqlx::query("UPDATE courses SET instructor_id = ? WHERE id = ?")
        .bind(instructor_id)
        .bind(drawn.course_id)
        .execute(&pool)
        .await
        .unwrap();
    let room_id = insert_room(&pool, Some("본관"), Some(2), "201호")
        .await
        .unwrap();
    insert_schedule(&pool, drawn.course_id, 4, 600, 660, None)
        .await
        .unwrap();
    insert_schedule(&pool, drawn.course_id, 2, 600, 660, Some(room_id))
        .await
        .unwrap();
    sqlx::query("UPDATE terms SET confirmation_required = 1 WHERE id = ?")
        .bind(drawn.term_id)
        .execute(&pool)
        .await
        .unwrap();
    let first_selected = term_roster(&pool, drawn.term_id).await.unwrap()[0].entries[0]
        .member
        .member_id;
    let application_id: i64 =
        sqlx::query_scalar("SELECT id FROM applications WHERE member_id = ? AND course_id = ?")
            .bind(first_selected)
            .bind(drawn.course_id)
            .fetch_one(&pool)
            .await
            .unwrap();
    let now = datetime!(2026-11-23 01:00:00 UTC);
    selection_changes::confirm(&pool, application_id, drawn.staff_id, now)
        .await
        .unwrap();

    let roster = term_roster(&pool, drawn.term_id).await.unwrap();

    let course = &roster[0];
    assert_eq!(course.instructor_name.as_deref(), Some("김강사"));
    let schedules: Vec<(Weekday, Option<&str>)> = course
        .schedules
        .iter()
        .map(|schedule| {
            (
                schedule.weekday,
                schedule.room.as_ref().map(|room| room.name.as_str()),
            )
        })
        .collect();
    assert_eq!(
        schedules,
        [(Weekday::Tuesday, Some("201호")), (Weekday::Thursday, None)]
    );
    let confirmed: Vec<(i64, bool)> = course
        .entries
        .iter()
        .filter(|entry| entry.result == RosterResult::Selected)
        .map(|entry| (entry.member.member_id, entry.confirmed))
        .collect();
    assert_eq!(confirmed.len(), 2);
    assert!(
        confirmed
            .iter()
            .all(|(member_id, confirmed)| *confirmed == (*member_id == first_selected))
    );
}

#[tokio::test]
async fn br_p12_course_without_instructor_or_schedule_reads_empty() {
    let (_dir, pool) = open_temp().await;
    let drawn = insert_drawn_course(&pool, 2, 5, true).await;

    let roster = term_roster(&pool, drawn.term_id).await.unwrap();

    assert_eq!(roster[0].instructor_name, None);
    assert!(roster[0].schedules.is_empty());
    assert!(roster[0].entries.iter().all(|entry| !entry.confirmed));
}

#[tokio::test]
async fn br_p11_records_export_with_column_codes() {
    let (_dir, pool) = open_temp().await;
    let drawn = insert_drawn_course(&pool, 2, 5, true).await;
    let spec = RosterSpec::new(RosterChoice {
        kind: RosterKind::PostedByCourse,
        include: &[RosterColumn::PhoneNumber],
        mask: &[RosterColumn::Name],
        mask_char: MaskChar::X,
    })
    .unwrap();

    record_export(
        &pool,
        drawn.term_id,
        &spec,
        1,
        drawn.staff_id,
        datetime!(2026-11-23 01:00:00 UTC),
    )
    .await
    .unwrap();

    let row: (String, String, String, String, i64) = sqlx::query_as(
        "SELECT kind, included_columns, masked_columns, mask_char, course_count
         FROM roster_exports",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(
        row,
        (
            "posted_by_course".to_owned(),
            "course_name,capacity,result,waitlist_number,name,member_no,phone_number,guaranteed"
                .to_owned(),
            "name,phone_number".to_owned(),
            "x".to_owned(),
            1
        )
    );
}
