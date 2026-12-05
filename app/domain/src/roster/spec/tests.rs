use super::*;
use RosterColumn::*;

// `use RosterColumn::*`로 가져온 `Result` 칸과 이름이 겹쳐 std::result::Result로 쓴다
fn spec(
    kind: RosterKind,
    include: &[RosterColumn],
    mask: &[RosterColumn],
) -> std::result::Result<RosterSpec, RosterError> {
    RosterSpec::new(RosterChoice {
        kind,
        include,
        mask,
        mask_char: MaskChar::Circle,
    })
}

#[test]
fn br_p2_raw_keeps_fixed_columns_and_adds_chosen_in_order() {
    let raw = spec(RosterKind::Raw, &[Gender, PhoneNumber], &[]).unwrap();

    assert_eq!(
        raw.columns(),
        [
            CourseName,
            Capacity,
            Result,
            WaitlistNumber,
            Name,
            MemberNo,
            PhoneNumber,
            Gender,
            Guaranteed
        ]
    );
    assert!(raw.masked().is_empty());
}

#[test]
fn br_p3_p4_posted_always_has_capacity_waitlist_and_guaranteed() {
    let posted = spec(RosterKind::PostedByMember, &[], &[Name]).unwrap();

    assert_eq!(
        posted.columns(),
        [
            CourseName,
            Capacity,
            Result,
            WaitlistNumber,
            Name,
            MemberNo,
            Guaranteed
        ]
    );
    assert_eq!(posted.masked(), [Name]);
}

#[test]
fn br_p5_posted_masks_phone_and_birth_date_even_if_not_asked() {
    let posted = spec(
        RosterKind::PostedByCourse,
        &[PhoneNumber, BirthDate, Gender],
        &[],
    )
    .unwrap();

    assert_eq!(posted.masked(), [PhoneNumber, BirthDate]);
    assert!(posted.includes(Gender));
}

#[test]
fn br_p6_mask_of_column_not_included_is_ignored() {
    let raw = spec(RosterKind::Raw, &[], &[PhoneNumber, Name]).unwrap();

    assert_eq!(raw.masked(), [Name]);
}

#[test]
fn refuses_columns_the_kind_cannot_choose() {
    assert_eq!(
        spec(RosterKind::PostedByCourse, &[Guaranteed], &[]).ok(),
        spec(RosterKind::PostedByCourse, &[], &[]).ok(),
        "늘 넣는 칸을 다시 고르는 것은 괜찮다"
    );
    assert_eq!(
        spec(RosterKind::Raw, &[], &[Gender]),
        Err(RosterError::NotMaskable(Gender))
    );
    assert_eq!(
        spec(RosterKind::PostedByMember, &[], &[Capacity]),
        Err(RosterError::NotMaskable(Capacity))
    );
}

#[test]
fn br_p12_attendance_always_has_name_and_chooses_member_columns() {
    let bare = spec(RosterKind::Attendance, &[], &[]).unwrap();
    let full = spec(
        RosterKind::Attendance,
        &[Gender, MemberNo, BirthDate, PhoneNumber],
        &[Name, MemberNo, PhoneNumber, BirthDate],
    )
    .unwrap();

    assert_eq!(bare.columns(), [CourseName, Capacity, Name]);
    assert!(bare.masked().is_empty());
    assert_eq!(
        full.columns(),
        [
            CourseName,
            Capacity,
            Name,
            MemberNo,
            PhoneNumber,
            BirthDate,
            Gender
        ]
    );
    assert_eq!(full.masked(), [Name, MemberNo, PhoneNumber, BirthDate]);
}

#[test]
fn br_p12_attendance_refuses_result_columns_and_gender_mask() {
    for column in [Result, WaitlistNumber, Guaranteed] {
        assert_eq!(
            spec(RosterKind::Attendance, &[column], &[]),
            Err(RosterError::NotIncludable(column))
        );
    }
    assert_eq!(
        spec(RosterKind::Attendance, &[Gender], &[Gender]),
        Err(RosterError::NotMaskable(Gender))
    );
}
