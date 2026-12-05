use super::*;

#[test]
fn name_trims_and_limits_length() {
    assert_eq!(
        TermName::parse(" 2027년 1학기 ").unwrap().as_str(),
        "2027년 1학기"
    );
    assert_eq!(TermName::parse(" "), Err(TermError::EmptyName));
    assert!(TermName::parse(&"가".repeat(30)).is_ok());
    assert_eq!(
        TermName::parse(&"가".repeat(31)),
        Err(TermError::NameTooLong)
    );
}
