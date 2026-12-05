use time::macros::{date, datetime};

use super::*;

#[test]
fn br_k7_fifth_failure_locks_for_five_minutes() {
    let now = datetime!(2027-03-02 09:00:00 UTC);

    assert_eq!(
        record_failed_pin(3, now),
        FailedPin {
            failed_count: 4,
            locked_until: None
        }
    );
    assert_eq!(
        record_failed_pin(4, now),
        FailedPin {
            failed_count: 0,
            locked_until: Some(now + Duration::minutes(5))
        }
    );
}

fn at(hour: u8, minute: u8, second: u8) -> OffsetDateTime {
    date!(2026 - 11 - 15)
        .with_hms(hour, minute, second)
        .unwrap()
        .assume_utc()
}

#[test]
fn account_unlocks_at_locked_until() {
    let until = Some(at(1, 5, 0));

    assert!(is_account_locked(until, at(1, 4, 59)));
    assert!(!is_account_locked(until, at(1, 5, 0)));
    assert!(!is_account_locked(None, at(1, 0, 0)));
}

#[test]
fn screen_locks_ten_minutes_after_last_request() {
    let last_seen = at(1, 0, 0);

    assert!(!is_screen_locked(last_seen, at(1, 9, 59)));
    assert!(is_screen_locked(last_seen, at(1, 10, 0)));
}
