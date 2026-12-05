use super::*;
use crate::roster::MaskChar;

#[test]
fn codes_are_stable() {
    let kinds: Vec<&str> = RosterKind::ALL.iter().map(|k| k.code()).collect();
    let chars: String = MaskChar::ALL.iter().map(|m| m.as_char()).collect();

    assert_eq!(
        kinds,
        ["raw", "posted_by_course", "posted_by_member", "attendance"]
    );
    assert_eq!(chars, "○*X");
    assert_eq!(RosterKind::PostedByMember.to_string(), "게시용 회원별");
}
