use super::*;

#[test]
fn br_w8_selected_needs_open_seat_but_waitlisted_always_returns() {
    assert!(WithdrawnFrom::Selected.can_restore(1));
    assert!(!WithdrawnFrom::Selected.can_restore(0));
    assert!(WithdrawnFrom::Waitlisted.can_restore(0));
}
