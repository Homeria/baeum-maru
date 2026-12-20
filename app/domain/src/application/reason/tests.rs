use super::*;

#[test]
fn reason_is_trimmed_and_up_to_100_chars() {
    assert_eq!(Reason::parse("  "), Ok(None));
    assert_eq!(
        Reason::parse(" 강사 허락 ").unwrap().unwrap().as_str(),
        "강사 허락"
    );
    assert!(Reason::parse(&"가".repeat(100)).unwrap().is_some());
    assert_eq!(Reason::parse(&"가".repeat(101)), Err(ReasonError::TooLong));
}

#[test]
fn nul_char_is_rejected() {
    assert_eq!(Reason::parse("\0사유"), Err(ReasonError::InvalidChar));
}
