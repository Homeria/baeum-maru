use super::*;

fn time(text: &str) -> ClassTime {
    ClassTime::parse(text).unwrap()
}

#[test]
fn class_time_reads_hh_mm() {
    assert_eq!(time("00:00").minutes(), 0);
    assert_eq!(time("09:05").minutes(), 545);
    assert_eq!(time("23:59").minutes(), 1439);
    assert_eq!(time("13:30").to_string(), "13:30");
}

#[test]
fn class_time_rejects_wrong_shape() {
    for bad in ["", "9:00", "24:00", "10:60", "10-00", "가나:다라", "10:000"] {
        assert_eq!(ClassTime::parse(bad), None, "{bad}");
    }
}

#[test]
fn class_time_from_minutes_stays_in_one_day() {
    assert_eq!(ClassTime::from_minutes(600), Some(time("10:00")));
    assert_eq!(ClassTime::from_minutes(1440), None);
}

#[test]
fn br_t4_end_must_be_after_start() {
    let same = Schedule::new(Weekday::Monday, time("10:00"), time("10:00"), None);
    let reversed = Schedule::new(Weekday::Monday, time("11:00"), time("10:00"), None);

    assert_eq!(same, None);
    assert_eq!(reversed, None);
}

#[test]
fn overlaps_only_on_same_weekday() {
    let monday = Schedule::new(Weekday::Monday, time("10:00"), time("11:00"), None).unwrap();
    let tuesday = Schedule::new(Weekday::Tuesday, time("10:00"), time("11:00"), None).unwrap();

    assert!(!monday.overlaps(tuesday));
}

#[test]
fn overlaps_when_times_cross() {
    let first = Schedule::new(Weekday::Monday, time("10:00"), time("11:00"), None).unwrap();
    let second = Schedule::new(Weekday::Monday, time("10:30"), time("12:00"), None).unwrap();
    let inside = Schedule::new(Weekday::Monday, time("10:15"), time("10:45"), None).unwrap();

    assert!(first.overlaps(second));
    assert!(second.overlaps(first));
    assert!(first.overlaps(inside));
}

#[test]
fn back_to_back_does_not_overlap() {
    let first = Schedule::new(Weekday::Monday, time("10:00"), time("11:00"), None).unwrap();
    let next = Schedule::new(Weekday::Monday, time("11:00"), time("12:00"), None).unwrap();

    assert!(!first.overlaps(next));
}
