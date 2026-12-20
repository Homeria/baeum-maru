use super::*;

#[test]
fn name_trims_spaces() {
    assert_eq!(MemberName::parse(" 회원1 ").unwrap().as_str(), "회원1");
}

#[test]
fn name_rejects_empty() {
    assert_eq!(MemberName::parse(""), Err(MemberError::EmptyName));
    assert_eq!(MemberName::parse("   "), Err(MemberError::EmptyName));
}

#[test]
fn name_counts_characters_not_bytes() {
    let thirty = "가".repeat(30);
    let thirty_one = "가".repeat(31);

    assert!(MemberName::parse(&thirty).is_ok());
    assert_eq!(
        MemberName::parse(&thirty_one),
        Err(MemberError::NameTooLong)
    );
}

#[test]
fn nul_char_is_rejected() {
    assert_eq!(
        MemberName::parse("회\0원"),
        Err(MemberError::NameInvalidChar)
    );
}
