use baeum_domain::{Capacity, MaskChar, RosterChoice};
use time::macros::date;

use super::*;
use test_support::{read_sheet, sample_roster};

#[test]
fn br_p1_builds_each_kind() {
    // 첫 시트의 줄들로 종류를 알아본다
    let first_rows = |kind: RosterKind| {
        let spec = RosterSpec::new(RosterChoice {
            kind,
            include: &[],
            mask: &[],
            mask_char: MaskChar::Circle,
        })
        .unwrap();
        let term = RosterTerm {
            name: "2027년 1학기",
            period: TermPeriod::new(date!(2027 - 03 - 02), date!(2027 - 06 - 30)).unwrap(),
            confirmation_required: false,
        };
        read_sheet(&build(&spec, &sample_roster(), &term).unwrap(), 0).1
    };

    let raw = first_rows(RosterKind::Raw);
    assert_eq!(
        (raw[0][0].as_str(), raw[2][0].as_str()),
        ("요가 초급 (정원 2명)", "당첨자")
    );
    let by_course = first_rows(RosterKind::PostedByCourse);
    assert_eq!(by_course[0][0], "요가 초급 (정원 2명)");
    assert!(by_course[1][0].starts_with("※"));
    assert_eq!(
        first_rows(RosterKind::PostedByMember)[0][0],
        "2027년 1학기 회원별 선발 결과"
    );
    let attendance = first_rows(RosterKind::Attendance);
    assert_eq!(
        (attendance[0][0].as_str(), attendance[3][0].as_str()),
        ("요가 초급 출석부", "번호")
    );
}

#[test]
fn sheet_names_follow_excel_rules() {
    let course = |name: &str| RosterCourse {
        course_id: 1,
        name: name.to_owned(),
        capacity: Capacity::new(20).unwrap(),
        instructor_name: None,
        schedules: Vec::new(),
        entries: Vec::new(),
    };
    let roster = [
        course("스마트폰: 카톡/사진 [기초]"),
        course("요가"),
        course("요가"),
        course("아주 긴 강좌 이름이 들어가는 경우를 위한 시험용 강좌 이름 초급 1반"),
    ];

    let names = sheet_names(&roster);

    assert_eq!(names[0], "스마트폰 카톡사진 기초(20)");
    assert_eq!(names[1], "요가(20)");
    assert_eq!(names[2], "요가-2(20)");
    assert_eq!(names[3].chars().count(), 31);
    assert!(names[3].ends_with("(20)"));
}
