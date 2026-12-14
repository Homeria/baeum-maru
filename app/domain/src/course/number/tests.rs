use super::*;

#[test]
fn number_is_1_to_9999() {
    assert_eq!(CourseNumber::new(1).unwrap().value(), 1);
    assert_eq!(CourseNumber::new(9999).unwrap().value(), 9999);
    for bad in [0, 10000, -1, i64::MAX] {
        assert_eq!(
            CourseNumber::new(bad),
            Err(CourseError::NumberOutOfRange),
            "{bad}"
        );
    }
}
