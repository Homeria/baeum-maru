use super::*;

#[test]
fn trims_ends_and_keeps_line_breaks() {
    let content = SharedMemoContent::parse("  첫 줄\n\n둘째 줄 \n").unwrap();

    assert_eq!(content.as_str(), "첫 줄\n\n둘째 줄");
}

#[test]
fn br_n1_content_is_required() {
    for input in ["", " ", "\n\t "] {
        assert_eq!(
            SharedMemoContent::parse(input).unwrap_err(),
            SharedMemoError::EmptyContent,
            "{input:?}"
        );
    }
}

#[test]
fn br_n1_content_is_up_to_500_chars() {
    assert!(SharedMemoContent::parse(&"가".repeat(500)).is_ok());
    assert_eq!(
        SharedMemoContent::parse(&"가".repeat(501)).unwrap_err(),
        SharedMemoError::ContentTooLong
    );
}

#[test]
fn br_n1_length_is_counted_in_chars_not_bytes() {
    // 한글은 3바이트지만 1자로 센다
    assert!(SharedMemoContent::parse(&"a가".repeat(250)).is_ok());
    assert_eq!(
        SharedMemoContent::parse(&format!("{}\n", "가".repeat(501))).unwrap_err(),
        SharedMemoError::ContentTooLong
    );
}

#[test]
fn debug_output_hides_content() {
    let content = SharedMemoContent::parse("가짜 내용입니다").unwrap();

    assert_eq!(format!("{content:?}"), "***");
    assert_eq!(format!("{:?}", Some(&content)), "Some(***)");
}

#[test]
fn br_n1_nul_char_is_rejected() {
    for input in ["\0가나", "가\0나", "가나\0"] {
        assert_eq!(
            SharedMemoContent::parse(input).unwrap_err(),
            SharedMemoError::ContentInvalidChar,
            "{input:?}"
        );
    }
}
