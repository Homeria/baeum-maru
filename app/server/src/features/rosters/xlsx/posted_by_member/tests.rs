use baeum_domain::{MaskChar, RosterChoice, RosterKind};

use super::*;
use crate::features::rosters::xlsx::test_support::{read_sheet, sample_roster};

fn spec(include: &[RosterColumn], mask: &[RosterColumn]) -> RosterSpec {
    RosterSpec::new(RosterChoice {
        kind: RosterKind::PostedByMember,
        include,
        mask,
        mask_char: MaskChar::Circle,
    })
    .unwrap()
}

#[test]
fn br_p3_one_row_per_member_in_name_order_with_result_lines() {
    let mut roster = sample_roster();
    // 홍길동이 서예에도 대기 2번으로 있다
    let mut again = roster[0].entries[0].clone();
    again.result = RosterResult::Waitlisted;
    again.waitlist_number = Some(2);
    again.guaranteed = false;
    roster[1].entries.push(again);

    let bytes =
        posted_by_member(&spec(&[], &[RosterColumn::Name]), &roster, "2027년 1학기").unwrap();

    let (name, rows) = read_sheet(&bytes, 0);
    assert_eq!(name, "회원별 결과");
    assert_eq!(rows[0][0], "2027년 1학기 회원별 선발 결과");
    assert!(rows[2][0].starts_with("※ 동명이인은"));
    assert_eq!(
        rows[3..],
        [
            ["번호", "이름", "회원번호", "당첨 강좌", "대기 강좌(순번)"],
            ["1", "김○", "00034", "-", "대기 1번 | 요가 초급"],
            ["2", "박○희", "00078", "당첨 | 서예", "-"],
            ["3", "홍○동", "00012", "당첨 | 요가 초급", "대기 2번 | 서예"],
        ]
    );
}

#[test]
fn several_courses_go_on_separate_lines_in_one_cell() {
    let mut roster = sample_roster();
    // 박영희가 요가 초급에도 당첨(자리 보장 아님)
    let mut again = roster[1].entries[0].clone();
    again.guaranteed = false;
    roster[0].entries.push(again);
    // 홍길동(자리 보장)이 서예에도 당첨
    let mut guaranteed = roster[0].entries[0].clone();
    guaranteed.guaranteed = false;
    roster[1].entries.push(guaranteed);

    let bytes = posted_by_member(&spec(&[], &[]), &roster, "2027년 1학기").unwrap();

    let (_, rows) = read_sheet(&bytes, 0);
    assert_eq!(rows[5][3], "당첨 | 요가 초급\n당첨 | 서예");
    // 자리 보장 줄이 섞여도(글자색만 다름) 글자는 같다
    assert_eq!(rows[6][3], "당첨 | 요가 초급\n당첨 | 서예");
}

#[test]
fn br_p5_member_details_follow_member_no_and_are_masked() {
    let bytes = posted_by_member(
        &spec(&[RosterColumn::BirthDate, RosterColumn::Gender], &[]),
        &sample_roster(),
        "2027년 1학기",
    )
    .unwrap();

    let (_, rows) = read_sheet(&bytes, 0);
    assert_eq!(
        rows[3],
        [
            "번호",
            "이름",
            "회원번호",
            "생년월일",
            "성별",
            "당첨 강좌",
            "대기 강좌(순번)"
        ]
    );
    assert_eq!(
        rows[6],
        [
            "3",
            "홍길동",
            "00012",
            "1950년",
            "남",
            "당첨 | 요가 초급",
            "-"
        ]
    );
}
