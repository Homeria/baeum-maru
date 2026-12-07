use super::*;

#[test]
fn br_o1_name_trims_spaces() {
    let name = OrganizationName::parse(" 배움 문화센터 ").unwrap();

    assert_eq!(name.as_str(), "배움 문화센터");
}

#[test]
fn br_o1_name_rejects_empty_and_too_long() {
    assert_eq!(
        OrganizationName::parse("  "),
        Err(OrganizationError::EmptyName)
    );
    assert!(OrganizationName::parse(&"가".repeat(40)).is_ok());
    assert_eq!(
        OrganizationName::parse(&"가".repeat(41)),
        Err(OrganizationError::NameTooLong)
    );
}
