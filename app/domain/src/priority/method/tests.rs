use super::*;

#[test]
fn method_code_round_trips() {
    for method in PriorityMethod::ALL {
        assert_eq!(PriorityMethod::from_code(method.code()), Some(method));
    }
    assert_eq!(PriorityMethod::from_code("quota"), None);
}
