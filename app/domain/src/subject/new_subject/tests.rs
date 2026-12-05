use super::*;

#[test]
fn parse_keeps_category() {
    let subject = NewSubject::parse(SubjectInput {
        name: "요가",
        category: Some("취미여가"),
    })
    .unwrap();

    assert_eq!(subject.name().as_str(), "요가");
    assert_eq!(
        subject.category().map(CategoryName::as_str),
        Some("취미여가")
    );
}

#[test]
fn missing_or_blank_category_is_none() {
    for category in [None, Some(""), Some("  ")] {
        let subject = NewSubject::parse(SubjectInput {
            name: "요가",
            category,
        })
        .unwrap();

        assert_eq!(subject.category(), None, "{category:?}");
    }
}

#[test]
fn collects_every_error_in_field_order() {
    let long = "가".repeat(21);
    let errors = NewSubject::parse(SubjectInput {
        name: "",
        category: Some(&long),
    })
    .unwrap_err();

    assert_eq!(
        errors,
        [SubjectError::EmptyName, SubjectError::CategoryTooLong]
    );
}
