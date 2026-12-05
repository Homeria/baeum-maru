use super::*;

#[test]
fn name_trims_spaces() {
    assert_eq!(RoomName::parse(" 다목적실 ").unwrap().as_str(), "다목적실");
}

#[test]
fn name_rejects_empty_and_too_long() {
    assert_eq!(RoomName::parse("  "), Err(RoomError::EmptyName));
    assert!(RoomName::parse(&"가".repeat(30)).is_ok());
    assert_eq!(
        RoomName::parse(&"가".repeat(31)),
        Err(RoomError::NameTooLong)
    );
}
