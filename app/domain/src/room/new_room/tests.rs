use super::*;

fn input() -> RoomInput<'static> {
    RoomInput {
        name: "다목적실",
        building: "본관",
        floor: Some(3),
    }
}

#[test]
fn br_r1_allows_room_without_floor() {
    let room = NewRoom::parse(RoomInput {
        floor: None,
        ..input()
    })
    .unwrap();

    assert_eq!(room.name().as_str(), "다목적실");
    assert_eq!(room.building().as_str(), "본관");
    assert_eq!(room.floor(), None);
}

#[test]
fn parse_keeps_floor() {
    let room = NewRoom::parse(input()).unwrap();

    assert_eq!(room.floor().map(Floor::value), Some(3));
}

#[test]
fn collects_every_error_in_field_order() {
    let errors = NewRoom::parse(RoomInput {
        name: "",
        building: " ",
        floor: Some(0),
    })
    .unwrap_err();

    assert_eq!(
        errors,
        [
            RoomError::EmptyName,
            RoomError::EmptyBuilding,
            RoomError::InvalidFloor
        ]
    );
}
