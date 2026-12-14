use super::*;

#[test]
fn course_taking_applications_needs_capacity() {
    let enrollment = Enrollment::new(true, Some(20)).unwrap();

    assert!(enrollment.takes_applications());
    assert_eq!(enrollment.capacity().map(Capacity::value), Some(20));
    assert_eq!(
        Enrollment::new(true, None),
        Err(CourseError::MissingCapacity)
    );
    assert_eq!(
        Enrollment::new(true, Some(0)),
        Err(CourseError::CapacityOutOfRange)
    );
}

#[test]
fn br_t9_open_course_has_no_capacity() {
    let enrollment = Enrollment::new(false, None).unwrap();

    assert!(!enrollment.takes_applications());
    assert_eq!(enrollment.capacity(), None);
    assert_eq!(
        Enrollment::new(false, Some(20)),
        Err(CourseError::CapacityOnOpenCourse)
    );
}
