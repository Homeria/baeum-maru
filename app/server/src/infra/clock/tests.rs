use time::macros::datetime;

use super::*;

#[test]
fn local_date_is_the_date_in_local_offset() {
    let now = datetime!(2026-11-15 23:30 UTC);
    let offset = UtcOffset::local_offset_at(now).unwrap_or(UtcOffset::UTC);

    assert_eq!(local_date(now), now.to_offset(offset).date());
}
