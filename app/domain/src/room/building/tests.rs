use super::*;

#[test]
fn br_r1_building_is_required() {
    assert_eq!(BuildingName::parse(""), Err(RoomError::EmptyBuilding));
    assert_eq!(BuildingName::parse("   "), Err(RoomError::EmptyBuilding));
}

#[test]
fn building_trims_and_limits_length() {
    assert_eq!(BuildingName::parse(" 별관 ").unwrap().as_str(), "별관");
    assert!(BuildingName::parse(&"가".repeat(20)).is_ok());
    assert_eq!(
        BuildingName::parse(&"가".repeat(21)),
        Err(RoomError::BuildingTooLong)
    );
}
