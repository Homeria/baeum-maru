use time::macros::date;

use super::*;

fn today() -> Date {
    date!(2026 - 11 - 15)
}

fn input() -> MemberInput<'static> {
    MemberInput {
        member_no: "00001",
        name: "회원1",
        phone_number: "010-0000-0001",
        birth_date: None,
        gender: None,
    }
}

#[test]
fn br_m4_allows_only_required_fields() {
    let member = NewMember::parse(input(), today()).unwrap();

    assert_eq!(member.member_no().expose().as_str(), "00001");
    assert_eq!(member.phone_number().expose().as_str(), "01000000001");
    assert!(member.birth_date().is_none());
    assert!(member.gender().is_none());
}

#[test]
fn br_m4_allows_optional_fields() {
    let birth_date = date!(1950 - 03 - 01);
    let member = NewMember::parse(
        MemberInput {
            birth_date: Some(birth_date),
            gender: Some(Gender::Female),
            ..input()
        },
        today(),
    )
    .unwrap();

    assert_eq!(member.birth_date().map(|d| *d.expose()), Some(birth_date));
    assert_eq!(member.gender().map(|g| *g.expose()), Some(Gender::Female));
}

#[test]
fn br_m4_rejects_missing_required_fields() {
    let result = NewMember::parse(
        MemberInput {
            member_no: "",
            name: " ",
            phone_number: "",
            ..input()
        },
        today(),
    );

    assert_eq!(
        result,
        Err(vec![
            MemberError::InvalidMemberNo,
            MemberError::EmptyName,
            MemberError::InvalidPhoneNumber,
        ])
    );
}

#[test]
fn collects_every_error_in_field_order() {
    let result = NewMember::parse(
        MemberInput {
            phone_number: "123",
            birth_date: Some(date!(2026 - 11 - 16)),
            ..input()
        },
        today(),
    );

    assert_eq!(
        result,
        Err(vec![
            MemberError::InvalidPhoneNumber,
            MemberError::BirthDateInFuture,
        ])
    );
}

#[test]
fn birth_date_today_is_allowed() {
    let result = NewMember::parse(
        MemberInput {
            birth_date: Some(today()),
            ..input()
        },
        today(),
    );

    assert!(result.is_ok());
}

#[test]
fn debug_output_hides_member_details() {
    let member = NewMember::parse(input(), today()).unwrap();

    let printed = format!("{member:?}");

    assert!(!printed.contains("회원1"));
    assert!(!printed.contains("00001"));
    assert!(!printed.contains("01000000001"));
}
