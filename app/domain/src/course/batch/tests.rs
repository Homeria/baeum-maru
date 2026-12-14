use time::Weekday;

use super::*;
use crate::course::{CourseInput, ScheduleInput};

/// 과목, 수준, 반, 번호만 다른 강좌. 수업 시간은 월요일 한 줄.
fn course(
    subject_id: i64,
    level: Option<&str>,
    section: Option<&str>,
    number: Option<i64>,
) -> NewCourse {
    NewCourse::parse(CourseInput {
        number,
        subject_id: Some(subject_id),
        level,
        section,
        takes_applications: true,
        capacity: Some(20),
        instructor_id: None,
        schedules: vec![ScheduleInput {
            weekday: Weekday::Monday,
            start: "10:00",
            end: "11:00",
            room_id: None,
        }],
    })
    .unwrap()
}

fn conflict(row: usize, earlier: usize, kind: BatchConflictKind) -> BatchConflict {
    BatchConflict { row, earlier, kind }
}

#[test]
fn different_courses_do_not_conflict() {
    let courses = [
        course(1, Some("초급"), Some("1반"), Some(101)),
        course(1, Some("초급"), Some("2반"), Some(102)),
        course(1, Some("중급"), None, None),
        course(2, Some("초급"), Some("1반"), None),
    ];

    assert_eq!(find_batch_conflicts(&courses), []);
}

#[test]
fn br_t3_same_subject_level_section_conflicts_with_first_row() {
    let courses = [
        course(1, Some("초급"), Some("1반"), None),
        course(1, Some("초급"), Some("2반"), None),
        course(1, Some("초급"), Some("1반"), None),
        course(1, Some("초급"), Some("1반"), None),
    ];

    assert_eq!(
        find_batch_conflicts(&courses),
        [
            conflict(2, 0, BatchConflictKind::SameCourse),
            conflict(3, 0, BatchConflictKind::SameCourse),
        ]
    );
}

#[test]
fn br_t3_empty_level_and_section_count_as_same_value() {
    let courses = [course(1, None, None, None), course(1, None, None, None)];

    assert_eq!(
        find_batch_conflicts(&courses),
        [conflict(1, 0, BatchConflictKind::SameCourse)]
    );
}

#[test]
fn br_t8_same_number_conflicts_but_empty_numbers_do_not() {
    let courses = [
        course(1, Some("초급"), None, Some(101)),
        course(1, Some("중급"), None, None),
        course(2, None, None, Some(101)),
        course(1, Some("고급"), None, None),
    ];

    assert_eq!(
        find_batch_conflicts(&courses),
        [conflict(2, 0, BatchConflictKind::SameNumber)]
    );
}

#[test]
fn row_with_both_conflicts_lists_br_t3_first() {
    let courses = [
        course(1, Some("초급"), None, Some(101)),
        course(1, Some("초급"), None, Some(101)),
    ];

    assert_eq!(
        find_batch_conflicts(&courses),
        [
            conflict(1, 0, BatchConflictKind::SameCourse),
            conflict(1, 0, BatchConflictKind::SameNumber),
        ]
    );
}
