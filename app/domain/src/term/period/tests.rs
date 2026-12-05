use time::{Month, Weekday};

use super::*;

fn date(month: u8, day: u8) -> Date {
    Date::from_calendar_date(2027, Month::try_from(month).unwrap(), day).unwrap()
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
