use time::Weekday;

use super::*;
use crate::course::Capacity;

fn row(weekday: Weekday, start: &'static str, end: &'static str) -> ScheduleInput<'static> {
    ScheduleInput {
        weekday,
        start,
        end,
        room_id: None,
    }
}

fn input() -> CourseInput<'static> {
    CourseInput {
        number: Some(101),
        subject_id: Some(1),
        level: Some("초급"),
        section: Some("1반"),
        takes_applications: true,
        capacity: Some(20),
        instructor_id: None,
        schedules: vec![
            row(Weekday::Monday, "10:00", "11:00"),
            row(Weekday::Wednesday, "10:00", "11:00"),
        ],
    }
}

#[test]
fn parse_keeps_every_field() {
    let course = NewCourse::parse(input()).unwrap();

    assert_eq!(course.number().map(CourseNumber::value), Some(101));
    assert_eq!(course.subject_id(), 1);
    assert_eq!(course.level().map(LevelName::as_str), Some("초급"));
    assert_eq!(course.section().map(SectionName::as_str), Some("1반"));
    assert_eq!(
        course.enrollment().capacity().map(Capacity::value),
        Some(20)
    );
    assert_eq!(course.schedules().len(), 2);
    assert_eq!(course.schedules()[1].weekday(), Weekday::Wednesday);
}

#[test]
fn rooms_can_differ_by_row() {
    let course = NewCourse::parse(CourseInput {
        schedules: vec![
            ScheduleInput {
                room_id: Some(5),
                ..row(Weekday::Monday, "10:00", "11:00")
            },
            ScheduleInput {
                room_id: Some(7),
                ..row(Weekday::Wednesday, "10:00", "11:00")
            },
        ],
        ..input()
    })
    .unwrap();

    let rooms: Vec<Option<i64>> = course.schedules().iter().map(|s| s.room_id()).collect();
    assert_eq!(rooms, [Some(5), Some(7)]);
}

#[test]
fn br_t4_needs_at_least_one_schedule() {
    let errors = NewCourse::parse(CourseInput {
        schedules: Vec::new(),
        ..input()
    })
    .unwrap_err();

    assert_eq!(errors, [CourseError::NoSchedule]);
}

#[test]
fn br_t4_reports_each_bad_row() {
    let errors = NewCourse::parse(CourseInput {
        schedules: vec![
            row(Weekday::Monday, "10:00", "11:00"),
            row(Weekday::Tuesday, "", "11:00"),
            row(Weekday::Wednesday, "11:00", "10:00"),
        ],
        ..input()
    })
    .unwrap_err();

    assert_eq!(
        errors,
        [
            CourseError::InvalidTime { row: 2 },
            CourseError::EndNotAfterStart { row: 3 }
        ]
    );
}

#[test]
fn br_t4_rows_in_one_course_must_not_overlap() {
    let errors = NewCourse::parse(CourseInput {
        schedules: vec![
            row(Weekday::Monday, "10:00", "11:00"),
            row(Weekday::Wednesday, "10:00", "11:00"),
            row(Weekday::Monday, "10:30", "11:30"),
        ],
        ..input()
    })
    .unwrap_err();

    assert_eq!(
        errors,
        [CourseError::SchedulesOverlap {
            first: 1,
            second: 3
        }]
    );
}

#[test]
fn collects_every_error_in_screen_order() {
    let errors = NewCourse::parse(CourseInput {
        number: Some(0),
        subject_id: None,
        level: Some(&"가".repeat(21)),
        section: None,
        takes_applications: true,
        capacity: None,
        instructor_id: None,
        schedules: Vec::new(),
    })
    .unwrap_err();

    assert_eq!(
        errors,
        [
            CourseError::NumberOutOfRange,
            CourseError::MissingSubject,
            CourseError::LevelTooLong,
            CourseError::MissingCapacity,
            CourseError::NoSchedule
        ]
    );
}

#[test]
fn br_t8_number_is_optional() {
    let course = NewCourse::parse(CourseInput {
        number: None,
        ..input()
    })
    .unwrap();

    assert_eq!(course.number(), None);
}

#[test]
fn br_t9_open_course_leaves_capacity_empty() {
    let course = NewCourse::parse(CourseInput {
        takes_applications: false,
        capacity: None,
        ..input()
    })
    .unwrap();

    assert_eq!(course.enrollment(), Enrollment::Open);
}
