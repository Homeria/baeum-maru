use super::*;

#[test]
fn rule_code_round_trips() {
    for rule in ApplicationRule::ALL {
        assert_eq!(ApplicationRule::from_code(rule.code()), Some(rule));
    }
    assert_eq!(ApplicationRule::from_code("unknown"), None);
}

#[test]
fn br_a7_only_duplicate_cannot_be_overridden() {
    assert!(!ApplicationRule::NoDuplicate.can_override());
    assert!(ApplicationRule::NoTimeOverlap.can_override());
    assert!(ApplicationRule::NoSameSubject.can_override());
    assert!(ApplicationRule::MaxApplications.can_override());
}
