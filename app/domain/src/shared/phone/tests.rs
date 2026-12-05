use super::*;

#[test]
fn phone_number_keeps_only_digits() {
    for input in ["010-0000-0001", "01000000001", "010 0000 0001"] {
        assert_eq!(
            PhoneNumber::parse(input).unwrap().as_str(),
            "01000000001",
            "{input}"
        );
    }
}

#[test]
fn phone_number_accepts_home_phones() {
    for ok in ["02-000-0001", "032-000-0001", "0320000001"] {
        assert!(PhoneNumber::parse(ok).is_ok(), "{ok}");
    }
}

#[test]
fn phone_number_rejects_wrong_shapes() {
    for bad in [
        "",
        "1000000001",
        "010-0000",
        "010-0000-00001",
        "010-0000-000a",
        "(010)0000-0001",
        "+82-10-0000-0001",
    ] {
        assert_eq!(PhoneNumber::parse(bad), Err(InvalidPhoneNumber), "{bad}");
    }
}

#[test]
fn format_splits_into_three_groups_or_keeps_as_is() {
    assert_eq!(format_phone_number("0311234567"), "031-123-4567");
    assert_eq!(format_phone_number("12345"), "12345");
}
