use super::*;

#[test]
fn required_trims_and_counts_characters() {
    assert_eq!(
        required_text(" 회원1 ", 3, "빔", "김", "독"),
        Ok("회원1".to_owned())
    );
    assert_eq!(required_text("   ", 3, "빔", "김", "독"), Err("빔"));
    assert_eq!(required_text("가나다라", 3, "빔", "김", "독"), Err("김"));
}

#[test]
fn optional_is_none_when_blank() {
    assert_eq!(optional_text(" ", 3, "김", "독"), Ok(None));
    assert_eq!(
        optional_text(" 초급 ", 3, "김", "독"),
        Ok(Some("초급".to_owned()))
    );
    assert_eq!(optional_text("가나다라", 3, "김", "독"), Err("김"));
}

#[test]
fn nul_char_is_rejected_wherever_it_is() {
    for input in ["\0가나", "가\0나", "가나\0", " \0 ", "\0"] {
        assert_eq!(
            required_text(input, 10, "빔", "김", "독"),
            Err("독"),
            "{input:?}"
        );
        assert_eq!(optional_text(input, 10, "김", "독"), Err("독"), "{input:?}");
    }
}
