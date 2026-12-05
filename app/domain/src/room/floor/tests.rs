use super::*;

#[test]
fn floor_accepts_basement_2_to_5() {
    for ok in [-2, -1, 1, 2, 3, 4, 5] {
        assert_eq!(Floor::new(ok).unwrap().value(), i8::try_from(ok).unwrap());
    }
}

#[test]
fn floor_rejects_zero_and_out_of_range() {
    for bad in [0, -3, 6, 300, i32::MIN] {
        assert_eq!(Floor::new(bad), Err(RoomError::InvalidFloor), "{bad}");
    }
}

#[test]
fn floors_sort_from_basement_up() {
    let mut floors = [3, -1, 1, -2].map(|n| Floor::new(n).unwrap());
    floors.sort();

    assert_eq!(floors.map(Floor::value), [-2, -1, 1, 3]);
}
