use super::*;

#[test]
fn member_no_keeps_leading_zeros() {
    assert_eq!(MemberNo::parse("00123").unwrap().as_str(), "00123");
}

#[test]
fn member_no_accepts_letters_and_hyphen() {
    for ok in ["2024-0153", "A-17", "a-17", "1", "12345678901234567890"] {
        assert!(MemberNo::parse(ok).is_ok(), "{ok}");
    }
}

#[test]
fn member_no_trims_spaces() {
    assert_eq!(MemberNo::parse("  A-17 ").unwrap().as_str(), "A-17");
}

#[test]
fn member_no_rejects_wrong_shapes() {
    for bad in ["", "   ", "12 34", "회원1", "A_17", "123456789012345678901"] {
        assert_eq!(
            MemberNo::parse(bad),
            Err(MemberError::InvalidMemberNo),
            "{bad}"
        );
    }
}

#[test]
fn member_no_case_is_kept() {
    assert_ne!(MemberNo::parse("a-17"), MemberNo::parse("A-17"));
}
