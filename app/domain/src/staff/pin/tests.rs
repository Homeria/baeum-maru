use super::*;

#[test]
fn br_k4_pin_is_four_to_eight_digits() {
    for ok in ["1234", "12345678", " 0000 "] {
        assert!(Pin::parse(ok, Role::Staff).is_ok(), "{ok}");
    }
    for bad in ["123", "123456789", "12a4", "", "１２３４"] {
        assert_eq!(
            Pin::parse(bad, Role::Staff),
            Err(StaffError::InvalidPin),
            "{bad}"
        );
    }
}

#[test]
fn br_k4_admin_pin_is_six_digits_or_more() {
    assert_eq!(
        Pin::parse("12345", Role::Admin),
        Err(StaffError::AdminPinTooShort)
    );
    assert!(Pin::parse("123456", Role::Admin).is_ok());
}

#[test]
fn pin_debug_hides_digits() {
    let pin = Pin::parse("1234", Role::Staff).unwrap();
    assert_eq!(format!("{pin:?}"), "Pin(***)");
}
