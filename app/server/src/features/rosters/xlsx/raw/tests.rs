use baeum_domain::{MaskChar, RosterChoice, RosterColumn};

use super::*;
use crate::features::rosters::xlsx::test_support::{read_sheet, sample_roster};

fn spec(include: &[RosterColumn], mask: &[RosterColumn]) -> RosterSpec {
    RosterSpec::new(RosterChoice {
        kind: RosterKind::Raw,
        include,
        mask,
        mask_char: MaskChar::Circle,
    })
    .unwrap()
}

#[test]
fn br_p2_one_sheet_per_course_with_selected_and_waitlisted_side_by_side() {
    let mut roster = sample_roster();
    // 서예에 대기자 두 명을 더 둔다. 당첨자(한 명)보다 길다
    let waiting = roster[0].entries[1].clone();
    for number in 1..=2 {
        let mut more = waiting.clone();
        more.waitlist_number = Some(number);
        roster[1].entries.push(more);
    }

    let bytes = raw_roster(&spec(&[], &[]), &roster).unwrap();

    let (name, rows) = read_sheet(&bytes, 0);
    assert_eq!(name, "요가 초급(2)");
    assert_eq!(rows[0][0], "요가 초급 (정원 2명)");
    // 포기한 남궁민수는 없다
    assert_eq!(
        rows[2..],
        [
            ["당첨자", "회원번호", "대기자", "회원번호", "대기 순번"],
            ["홍길동", "00012", "김철", "00034", "1"],
        ]
    );
    let (second, rows) = read_sheet(&bytes, 1);
    assert_eq!(second, "서예(1)");
    assert_eq!(rows[3], ["박영희", "00078", "김철", "00034", "1"]);
    assert_eq!(rows[4], ["", "", "김철", "00034", "2"]);
}

#[test]
fn br_p6_p7_chosen_columns_go_in_each_group_masked_or_not() {
    use RosterColumn::*;
    let chosen = spec(&[PhoneNumber, BirthDate, Gender], &[Name, BirthDate]);

    let bytes = raw_roster(&chosen, &sample_roster()).unwrap();

    let (_, rows) = read_sheet(&bytes, 0);
    assert_eq!(
        rows[2..],
        [
            [
                "당첨자",
                "회원번호",
                "연락처",
                "생년월일",
                "성별",
                "대기자",
                "회원번호",
                "연락처",
                "생년월일",
                "성별",
                "대기 순번"
            ],
            [
                "홍○동",
                "00012",
                "010-1234-5678",
                "1950년",
                "남",
                "김○",
                "00034",
                "02-123-4567",
                "",
                "",
                "1"
            ],
        ]
    );
}
