use super::*;

#[test]
fn category_is_optional() {
    assert_eq!(CategoryName::parse(""), Ok(None));
    assert_eq!(CategoryName::parse("   "), Ok(None));
}

#[test]
fn category_trims_and_limits_length() {
    assert_eq!(
        CategoryName::parse(" 평생교육 ").unwrap().unwrap().as_str(),
        "평생교육"
    );
    assert!(CategoryName::parse(&"가".repeat(20)).unwrap().is_some());
    assert_eq!(
        CategoryName::parse(&"가".repeat(21)),
        Err(SubjectError::CategoryTooLong)
    );
}
