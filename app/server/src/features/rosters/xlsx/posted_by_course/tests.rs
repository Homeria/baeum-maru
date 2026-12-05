use baeum_domain::{MaskChar, RosterChoice, RosterColumn, RosterKind};

use super::*;
use crate::features::rosters::xlsx::test_support::{read_sheet, sample_roster};

fn spec(include: &[RosterColumn], mask: &[RosterColumn]) -> RosterSpec {
    RosterSpec::new(RosterChoice {
        kind: RosterKind::PostedByCourse,
        include,
        mask,
        mask_char: MaskChar::Circle,
    })
    .unwrap()
}

#[test]
fn br_p3_one_sheet_per_course_without_withdrawn() {
    let bytes = posted_by_course(&spec(&[], &[RosterColumn::Name]), &sample_roster()).unwrap();

    let (name, rows) = read_sheet(&bytes, 0);
    assert_eq!(name, "요가 초급(2)");
    assert_eq!(rows[0][0], "요가 초급 (정원 2명)");
    assert!(rows[1][0].starts_with("※ 동명이인은"));
    assert_eq!(
        rows[3..],
        [
            ["당첨자", "회원번호", "대기자", "회원번호", "대기 순번"],
            ["홍○동", "00012", "김○", "00034", "1"],
        ]
    );
    let (second, _) = read_sheet(&bytes, 1);
    assert_eq!(second, "서예(1)");
}

#[test]
fn br_p5_chosen_phone_is_masked() {
    let bytes =
        posted_by_course(&spec(&[RosterColumn::PhoneNumber], &[]), &sample_roster()).unwrap();

    let (_, rows) = read_sheet(&bytes, 0);
    assert_eq!(rows[3][..3], ["당첨자", "회원번호", "연락처"]);
    assert_eq!(rows[4][2], "010-○○○○-5678");
    assert_eq!(rows[4][5], "02-○○○-4567");
}
