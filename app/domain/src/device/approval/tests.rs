use time::macros::datetime;

use super::*;

#[test]
fn br_k15_approval_closes_at_five_minutes() {
    let requested = datetime!(2026-11-24 01:00 UTC);

    assert_eq!(
        approval_time_left(requested, requested),
        Some(Duration::minutes(5))
    );
    assert_eq!(
        approval_time_left(requested, datetime!(2026-11-24 01:04:59 UTC)),
        Some(Duration::SECOND)
    );
    assert_eq!(
        approval_time_left(requested, datetime!(2026-11-24 01:05 UTC)),
        None
    );
}

#[test]
fn approval_time_left_stays_in_window_when_clock_goes_back() {
    let requested = datetime!(2026-11-24 01:00 UTC);

    assert_eq!(
        approval_time_left(requested, datetime!(2026-11-24 00:30 UTC)),
        Some(APPROVAL_WINDOW)
    );
}

#[test]
fn approval_code_is_six_digits() {
    assert_eq!(ApprovalCode::from_random(42).as_str(), "000042");
    assert_eq!(ApprovalCode::from_random(4_294_967_295).as_str(), "967295");
}
