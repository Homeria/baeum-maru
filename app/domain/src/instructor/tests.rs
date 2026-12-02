use super::*;

fn parse(name: &str, birth_year: Option<i64>) -> Result<NewInstructor, Vec<InstructorError>> {
    NewInstructor::parse(InstructorInput { name, birth_year }, 2026)
}

#[test]
fn trims_name_and_keeps_birth_year() {
    let instructor = parse(" 김강사 ", Some(1965)).unwrap();

    assert_eq!(instructor.name().as_str(), "김강사");
    assert_eq!(instructor.birth_year().map(BirthYear::value), Some(1965));
}

#[test]
fn birth_year_can_be_left_out() {
    assert_eq!(parse("김강사", None).unwrap().birth_year(), None);
}

#[test]
fn br_i1_birth_year_runs_from_1900_to_this_year() {
    assert!(parse("김강사", Some(1900)).is_ok());
    assert!(parse("김강사", Some(2026)).is_ok());
    for year in [1899, 2027, i64::MAX] {
        assert_eq!(
            parse("김강사", Some(year)).unwrap_err(),
            [InstructorError::BirthYearOutOfRange],
            "{year}"
        );
    }
}

#[test]
fn br_i1_name_is_required_and_up_to_20_chars() {
    assert!(parse(&"가".repeat(20), None).is_ok());
    assert_eq!(
        parse(&"가".repeat(21), None).unwrap_err(),
        [InstructorError::NameTooLong]
    );
}

#[test]
fn returns_every_error_in_field_order() {
    assert_eq!(
        parse(" ", Some(1800)).unwrap_err(),
        [
            InstructorError::EmptyName,
            InstructorError::BirthYearOutOfRange
        ]
    );
}
