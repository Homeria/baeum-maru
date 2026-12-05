use time::macros::date;

use super::*;

fn input(name: &str, role: Role, valid_until: Option<Date>) -> StaffInput<'_> {
    StaffInput {
        name,
        role,
        valid_until,
    }
}

#[test]
fn br_k5_temp_staff_needs_valid_until() {
    assert_eq!(
        StaffProfile::parse(input("직원1", Role::TempStaff, None)),
        Err(vec![StaffError::MissingValidUntil])
    );
    assert!(
        StaffProfile::parse(input("직원1", Role::TempStaff, Some(date!(2027 - 03 - 31)))).is_ok()
    );
    assert!(StaffProfile::parse(input("직원1", Role::Staff, None)).is_ok());
}

#[test]
fn new_staff_collects_every_error_in_screen_order() {
    let errors = NewStaff::parse(input("", Role::TempStaff, None), "12").unwrap_err();

    assert_eq!(
        errors,
        [
            StaffError::EmptyName,
            StaffError::InvalidPin,
            StaffError::MissingValidUntil
        ]
    );
}

#[test]
fn new_staff_pin_error_comes_first_without_name_error() {
    let errors = NewStaff::parse(input("직원1", Role::TempStaff, None), "12").unwrap_err();

    assert_eq!(
        errors,
        [StaffError::InvalidPin, StaffError::MissingValidUntil]
    );
}

#[test]
fn br_k5_valid_through_last_day() {
    let last_day = Some(date!(2027 - 03 - 31));

    assert!(is_valid_on(last_day, date!(2027 - 03 - 31)));
    assert!(!is_valid_on(last_day, date!(2027 - 04 - 01)));
    assert!(is_valid_on(None, date!(2099 - 01 - 01)));
}
