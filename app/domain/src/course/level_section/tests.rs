use super::*;

#[test]
fn level_and_section_are_optional() {
    assert_eq!(LevelName::parse("  "), Ok(None));
    assert_eq!(SectionName::parse(""), Ok(None));
    assert_eq!(
        LevelName::parse(" 초급 ").unwrap().unwrap().as_str(),
        "초급"
    );
    assert_eq!(
        SectionName::parse(&"가".repeat(21)),
        Err(CourseError::SectionTooLong)
    );
}
