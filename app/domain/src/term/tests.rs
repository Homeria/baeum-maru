use time::{Month, Weekday};

use super::*;

fn date(month: u8, day: u8) -> Date {
    Date::from_calendar_date(2027, Month::try_from(month).unwrap(), day).unwrap()
}

fn input() -> TermInput<'static> {
    TermInput {
        name: "2027년 1학기",
        starts_on: Some(date(3, 2)),
        ends_on: Some(date(6, 30)),
    }
}

#[test]
fn name_trims_and_limits_length() {
    assert_eq!(
        TermName::parse(" 2027년 1학기 ").unwrap().as_str(),
        "2027년 1학기"
    );
    assert_eq!(TermName::parse(" "), Err(TermError::EmptyName));
    assert!(TermName::parse(&"가".repeat(30)).is_ok());
    assert_eq!(
        TermName::parse(&"가".repeat(31)),
        Err(TermError::NameTooLong)
    );
}

#[test]
fn br_t2_end_can_not_come_before_start() {
    assert_eq!(
        TermPeriod::new(date(6, 30), date(3, 2)),
        Err(TermError::EndBeforeStart)
    );
}

#[test]
fn br_t2_one_day_term_is_fine() {
    let period = TermPeriod::new(date(3, 2), date(3, 2)).unwrap();

    assert_eq!(period.starts_on(), period.ends_on());
}

#[test]
fn parse_keeps_every_field() {
    let term = NewTerm::parse(input()).unwrap();

    assert_eq!(term.name().as_str(), "2027년 1학기");
    assert_eq!(term.period().starts_on(), date(3, 2));
    assert_eq!(term.period().ends_on(), date(6, 30));
}

#[test]
fn dates_are_required() {
    let errors = NewTerm::parse(TermInput {
        starts_on: None,
        ends_on: None,
        ..input()
    })
    .unwrap_err();

    assert_eq!(errors, [TermError::MissingStart, TermError::MissingEnd]);
}

#[test]
fn br_t2_is_reported_with_other_errors() {
    let errors = NewTerm::parse(TermInput {
        name: "",
        starts_on: Some(date(6, 30)),
        ends_on: Some(date(3, 2)),
    })
    .unwrap_err();

    assert_eq!(errors, [TermError::EmptyName, TermError::EndBeforeStart]);
}

#[test]
fn br_t2_alone_is_reported() {
    let errors = NewTerm::parse(TermInput {
        starts_on: Some(date(6, 30)),
        ends_on: Some(date(3, 2)),
        ..input()
    })
    .unwrap_err();

    assert_eq!(errors, [TermError::EndBeforeStart]);
}

#[test]
fn br_a3_max_applications_is_one_to_fifty() {
    assert_eq!(MaxApplications::new(1).unwrap().value(), 1);
    assert_eq!(MaxApplications::new(50).unwrap().value(), 50);
    for wrong in [0, 51, -1, 300] {
        assert_eq!(
            MaxApplications::new(wrong),
            Err(TermError::MaxApplicationsOutOfRange),
            "{wrong}"
        );
    }
}

#[test]
fn new_term_rules_start_on_without_limit() {
    let rules = ApplicationRules::default();

    assert!(rules.time_overlap);
    assert!(rules.same_subject);
    assert_eq!(rules.max_applications, None);
}

#[test]
fn br_p13_dates_on_lists_each_class_day_once() {
    let period = TermPeriod::new(date(3, 2), date(3, 16)).unwrap();

    assert_eq!(
        period.dates_on(&[Weekday::Tuesday, Weekday::Thursday]),
        [date(3, 2), date(3, 4), date(3, 9), date(3, 11), date(3, 16)]
    );
    assert_eq!(
        period.dates_on(&[Weekday::Monday, Weekday::Monday]),
        [date(3, 8), date(3, 15)]
    );
}

#[test]
fn br_p13_dates_on_is_empty_without_weekdays_or_matching_days() {
    let one_day = TermPeriod::new(date(3, 2), date(3, 2)).unwrap();

    assert_eq!(one_day.dates_on(&[Weekday::Tuesday]), [date(3, 2)]);
    assert!(one_day.dates_on(&[Weekday::Wednesday]).is_empty());
    assert!(one_day.dates_on(&[]).is_empty());
}
