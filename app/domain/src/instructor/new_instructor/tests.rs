use super::*;

fn parse(
    name: &str,
    phone: &str,
    memo: Option<&str>,
) -> Result<NewInstructor, Vec<InstructorError>> {
    NewInstructor::parse(InstructorInput { name, phone, memo })
}

#[test]
fn trims_name_and_memo_and_keeps_phone_digits() {
    let instructor = parse(" 김강사 ", "010-0000-1001", Some(" 요가 담당 ")).unwrap();

    assert_eq!(instructor.name().as_str(), "김강사");
    assert_eq!(instructor.phone().expose().as_str(), "01000001001");
    assert_eq!(
        instructor.memo().map(|memo| memo.expose().as_str()),
        Some("요가 담당")
    );
}

#[test]
fn memo_can_be_left_out_or_blank() {
    for memo in [None, Some(""), Some("  ")] {
        assert_eq!(
            parse("김강사", "01000001001", memo).unwrap().memo(),
            None,
            "{memo:?}"
        );
    }
}

#[test]
fn br_i1_phone_is_required_and_shaped_like_member_phone() {
    for phone in ["", " ", "1000001001", "010-0000-10011", "010-abcd-1001"] {
        assert_eq!(
            parse("김강사", phone, None).unwrap_err(),
            [InstructorError::InvalidPhoneNumber],
            "{phone}"
        );
    }
}

#[test]
fn br_i1_name_is_required_and_up_to_20_chars() {
    assert!(parse(&"가".repeat(20), "01000001001", None).is_ok());
    assert_eq!(
        parse(&"가".repeat(21), "01000001001", None).unwrap_err(),
        [InstructorError::NameTooLong]
    );
}

#[test]
fn br_i1_memo_is_up_to_200_chars() {
    assert!(parse("김강사", "01000001001", Some(&"가".repeat(200))).is_ok());
    assert_eq!(
        parse("김강사", "01000001001", Some(&"가".repeat(201))).unwrap_err(),
        [InstructorError::MemoTooLong]
    );
}

#[test]
fn returns_every_error_in_field_order() {
    assert_eq!(
        parse(" ", "", Some(&"가".repeat(201))).unwrap_err(),
        [
            InstructorError::EmptyName,
            InstructorError::InvalidPhoneNumber,
            InstructorError::MemoTooLong
        ]
    );
}

#[test]
fn debug_hides_phone_and_memo() {
    let instructor = parse("김강사", "01000001001", Some("요가 담당")).unwrap();

    let shown = format!("{instructor:?}");

    assert!(!shown.contains("01000001001"), "{shown}");
    assert!(!shown.contains("요가"), "{shown}");
}
