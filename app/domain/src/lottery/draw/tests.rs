use super::*;

fn capacity(value: i64) -> Capacity {
    Capacity::new(value).expect("1~200")
}

#[test]
fn br_l2_version_1_result_never_changes() {
    // 이 값이 바뀌면 옛 추첨 기록을 다시 만들 수 없다. 방식을 바꾸려면 새 버전을 더한다
    let ids: Vec<i64> = (1..=10).collect();
    let result = draw_lottery(
        &ids,
        capacity(6),
        LotterySeed::new(0x0123_4567_89AB_CDEF),
        LotteryVersion::V1,
    );
    assert_eq!(result.order(), [10, 4, 1, 8, 2, 3, 5, 7, 9, 6]);
    assert_eq!(result.selected(), [10, 4, 1, 8, 2, 3]);
    assert_eq!(result.waitlisted(), [5, 7, 9, 6]);
}

#[test]
fn br_l2_given_order_does_not_change_result() {
    let seed = LotterySeed::new(42);
    let sorted = draw_lottery(&[10, 20, 30], capacity(1), seed, LotteryVersion::V1);
    let mixed = draw_lottery(&[30, 10, 20], capacity(1), seed, LotteryVersion::V1);
    assert_eq!(sorted, mixed);
    assert_eq!(sorted.order(), [10, 30, 20]);
}

#[test]
fn br_s7_everyone_is_either_selected_or_waitlisted() {
    let ids: Vec<i64> = (1..=30).collect();
    let result = draw_lottery(&ids, capacity(20), LotterySeed::new(7), LotteryVersion::V1);
    assert_eq!(result.selected().len(), 20);
    assert_eq!(result.waitlisted().len(), 10);
    let mut everyone = result.order().to_vec();
    everyone.sort_unstable();
    assert_eq!(everyone, ids);
}

#[test]
fn br_s6_everyone_selected_when_not_over_capacity() {
    let result = draw_lottery(
        &[3, 1, 2],
        capacity(3),
        LotterySeed::new(7),
        LotteryVersion::V1,
    );
    assert_eq!(result.selected().len(), 3);
    assert!(result.waitlisted().is_empty());

    let empty = draw_lottery(&[], capacity(3), LotterySeed::new(7), LotteryVersion::V1);
    assert!(empty.order().is_empty());
}

#[test]
fn every_position_is_equally_likely() {
    // 신청 3건을 시드 0..30000으로 추첨하면 첫 자리는 셋이 각각 약 1만 번
    let mut first_counts = [0_u32; 3];
    for seed in 0..30_000 {
        let result = draw_lottery(
            &[0, 1, 2],
            capacity(1),
            LotterySeed::new(seed),
            LotteryVersion::V1,
        );
        let first = usize::try_from(result.selected()[0]).expect("0~2");
        first_counts[first] += 1;
    }
    for count in first_counts {
        assert!((9_500..=10_500).contains(&count), "{first_counts:?}");
    }
}
