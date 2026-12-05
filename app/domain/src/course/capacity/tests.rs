use super::*;

#[test]
fn capacity_is_1_to_200() {
    assert_eq!(Capacity::new(1).unwrap().value(), 1);
    assert_eq!(Capacity::new(200).unwrap().value(), 200);
    for bad in [0, 201, -1, i64::MAX] {
        assert_eq!(
            Capacity::new(bad),
            Err(CourseError::CapacityOutOfRange),
            "{bad}"
        );
    }
}
