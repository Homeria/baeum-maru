use super::*;

#[test]
fn br_a3_max_applications_is_one_to_fifty() {
    assert_eq!(MaxApplications::new(1).unwrap().value(), 1);
    assert_eq!(MaxApplications::new(50).unwrap().value(), 50);
    for wrong in [0, 51, -1, 300] {
        assert_eq!(
            MaxApplications::new(wrong),
            Err(TermError::MaxApplicationsOutOfRange),
            "{wrong}"
        );
    }
}

#[test]
fn new_term_rules_start_on_without_limit() {
    let rules = ApplicationRules::default();

    assert!(rules.time_overlap);
    assert!(rules.same_subject);
    assert_eq!(rules.max_applications, None);
}
