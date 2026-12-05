use super::*;

#[test]
fn name_trims_spaces() {
    assert_eq!(SubjectName::parse(" 요가 ").unwrap().as_str(), "요가");
}

#[test]
fn name_rejects_empty_and_too_long() {
    assert_eq!(SubjectName::parse("  "), Err(SubjectError::EmptyName));
    assert!(SubjectName::parse(&"가".repeat(30)).is_ok());
    assert_eq!(
        SubjectName::parse(&"가".repeat(31)),
        Err(SubjectError::NameTooLong)
    );
}

#[test]
fn name_keeps_inner_spaces_as_typed() {
    assert_eq!(
        SubjectName::parse("한글 교실").unwrap().as_str(),
        "한글 교실"
    );
}

#[test]
fn br_j1_key_ignores_every_space() {
    let key = |name: &str| SubjectName::parse(name).unwrap().key();

    assert_eq!(key("한글교실"), key("한글 교실"));
    assert_eq!(key("스마트폰 초급 반"), "스마트폰초급반");
}

#[test]
fn br_j1_key_tells_different_names_apart() {
    let key = |name: &str| SubjectName::parse(name).unwrap().key();

    assert_ne!(key("스마트폰"), key("스마트폰 활용"));
}
