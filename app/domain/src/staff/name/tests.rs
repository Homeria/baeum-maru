use super::*;

#[test]
fn br_k2_name_key_ignores_spaces() {
    assert_eq!(StaffName::parse(" 직원 1 ").unwrap().key(), "직원1");
}
