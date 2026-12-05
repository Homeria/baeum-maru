use baeum_domain::{ClassTime, MaskChar, RosterChoice, TermPeriod};
use time::macros::date;

use super::*;
use crate::features::rosters::xlsx::test_support::{read_sheet, sample_roster};

fn spec(include: &[RosterColumn], mask: &[RosterColumn]) -> RosterSpec {
    RosterSpec::new(RosterChoice {
        kind: RosterKind::Attendance,
        include,
        mask,
        mask_char: MaskChar::Circle,
    })
    .unwrap()
}

/// 2027-03-02(화)부터 2027-03-16(화)까지.
fn term(confirmation_required: bool) -> RosterTerm<'static> {
    RosterTerm {
        name: "2027년 1학기",
        period: TermPeriod::new(date!(2027 - 03 - 02), date!(2027 - 03 - 16)).unwrap(),
        confirmation_required,
    }
}

fn schedule(weekday: Weekday, start: u16, room: Option<(&str, &str)>) -> ScheduleRecord {
    ScheduleRecord {
        weekday,
        start: ClassTime::from_minutes(start).unwrap(),
        end: ClassTime::from_minutes(start + 60).unwrap(),
        room: room.map(|(building, name)| ScheduleRoom {
            id: if name == "201호" { 1 } else { 2 },
            building: building.to_owned(),
            name: name.to_owned(),
        }),
    }
}

/// 요가 초급에 당첨자를 하나 더 두고(이름이 앞서는 김가람) 화·목 수업과 강사를 둔다.
fn roster() -> Vec<RosterCourse> {
    let mut roster = sample_roster();
    let mut more = roster[0].entries[0].clone();
    more.guaranteed = false;
    more.member.member_id = 5;
    more.member.name = baeum_domain::Personal::new("김가람".to_owned());
    more.member.member_no = baeum_domain::Personal::new("00090".to_owned());
    roster[0].entries.push(more);
    roster[0].instructor_name = Some("김강사".to_owned());
    roster[0].schedules = vec![
        schedule(Weekday::Tuesday, 600, Some(("본관", "201호"))),
        schedule(Weekday::Thursday, 600, Some(("본관", "201호"))),
    ];
    roster
}

#[test]
fn br_p12_p13_selected_only_in_name_order_with_class_dates() {
    let bytes = attendance_sheets(&spec(&[], &[]), &roster(), &term(false)).unwrap();

    let (name, rows) = read_sheet(&bytes, 0);
    assert_eq!(name, "요가 초급(2)");
    assert_eq!(rows[0][0], "요가 초급 출석부");
    assert_eq!(
        rows[1][0],
        "강사: 김강사    수업 시간: 화·목 10:00~11:00    강의실: 본관 201호"
    );
    // 대기자 김철과 포기한 남궁민수는 없다
    assert_eq!(
        rows[3..],
        [
            [
                "번호",
                "이름",
                "3/2(화)",
                "3/4(목)",
                "3/9(화)",
                "3/11(목)",
                "3/16(화)"
            ],
            ["1", "김가람", "", "", "", "", ""],
            ["2", "홍길동", "", "", "", "", ""],
        ]
    );
}

#[test]
fn br_p12_course_without_instructor_or_schedule_has_blanks_and_no_dates() {
    let bytes = attendance_sheets(&spec(&[], &[]), &roster(), &term(false)).unwrap();

    let (name, rows) = read_sheet(&bytes, 1);
    assert_eq!(name, "서예(1)");
    assert_eq!(rows[1][0], "강사:     수업 시간:     강의실: ");
    assert_eq!(rows[3..], [["번호", "이름"], ["1", "박영희"]]);
}

#[test]
fn br_p12_confirmation_term_lists_only_confirmed() {
    let mut roster = roster();
    roster[0].entries[3].confirmed = true;

    let bytes = attendance_sheets(&spec(&[], &[]), &roster, &term(true)).unwrap();

    let (_, rows) = read_sheet(&bytes, 0);
    assert_eq!(rows.len(), 5);
    assert_eq!(rows[4][1], "김가람");
    let (_, empty) = read_sheet(&bytes, 1);
    assert_eq!(empty[3..], [["번호", "이름"]]);
}

#[test]
fn br_p12_chosen_columns_are_masked_as_asked() {
    use RosterColumn::*;
    let chosen = spec(
        &[MemberNo, PhoneNumber, BirthDate, Gender],
        &[Name, PhoneNumber, BirthDate],
    );

    let bytes = attendance_sheets(&chosen, &roster(), &term(false)).unwrap();

    let (_, rows) = read_sheet(&bytes, 0);
    assert_eq!(
        rows[3][..6],
        ["번호", "이름", "회원번호", "연락처", "생년월일", "성별"]
    );
    assert_eq!(
        rows[5][..6],
        ["2", "홍○동", "00012", "010-○○○○-5678", "1950년", "남"]
    );
}

#[test]
fn schedule_summary_groups_days_and_names_rooms() {
    let same = [
        schedule(Weekday::Monday, 600, Some(("", "201호"))),
        schedule(Weekday::Wednesday, 600, Some(("", "201호"))),
        schedule(Weekday::Friday, 840, Some(("", "201호"))),
    ];
    let different = [
        schedule(Weekday::Monday, 600, Some(("본관", "201호"))),
        schedule(Weekday::Monday, 840, None),
    ];

    assert_eq!(
        schedule_summary(&same),
        (
            "월·수 10:00~11:00, 금 14:00~15:00".to_owned(),
            "201호".to_owned()
        )
    );
    assert_eq!(
        schedule_summary(&different),
        (
            "월 10:00~11:00 본관 201호, 월 14:00~15:00 강의실 없음".to_owned(),
            "요일마다 다름".to_owned()
        )
    );
    assert_eq!(schedule_summary(&[]), (String::new(), String::new()));
}
