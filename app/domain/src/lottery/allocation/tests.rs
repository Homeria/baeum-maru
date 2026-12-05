use super::*;
use crate::lottery::draw_lottery;

fn capacity(value: i64) -> Capacity {
    Capacity::new(value).expect("1~200")
}

#[test]
fn br_s4_guaranteed_take_seats_and_rest_are_drawn_for_remaining() {
    let seed = LotterySeed::new(0x0123_4567_89AB_CDEF);
    let others: Vec<i64> = (1..=10).collect();

    let allocation = allocate(&[30, 20], &others, capacity(6), seed, LotteryVersion::V1).unwrap();

    assert_eq!(allocation.guaranteed(), [20, 30]);
    // 나머지는 정원 4명짜리 추첨과 같다 (ADR 0017: 섞는 방법은 버전 1 그대로)
    let plain = draw_lottery(&others, capacity(4), seed, LotteryVersion::V1);
    assert_eq!(allocation.draw(), &plain);
    assert_eq!(allocation.draw().selected(), [10, 4, 1, 8]);
}

#[test]
fn br_s4_without_guaranteed_is_same_as_plain_draw() {
    let seed = LotterySeed::new(7);
    let others: Vec<i64> = (1..=8).collect();

    let allocation = allocate(&[], &others, capacity(5), seed, LotteryVersion::V1).unwrap();

    assert_eq!(
        allocation.draw(),
        &draw_lottery(&others, capacity(5), seed, LotteryVersion::V1)
    );
}

#[test]
fn br_s4_guaranteed_filling_capacity_leaves_others_waitlisted() {
    let allocation = allocate(
        &[1, 2],
        &[3, 4, 5],
        capacity(2),
        LotterySeed::new(1),
        LotteryVersion::V1,
    )
    .unwrap();

    assert!(allocation.draw().selected().is_empty());
    assert_eq!(allocation.draw().waitlisted().len(), 3);
}

#[test]
fn br_s5_more_guaranteed_than_capacity_is_refused() {
    let result = allocate(
        &[1, 2, 3],
        &[4],
        capacity(2),
        LotterySeed::new(1),
        LotteryVersion::V1,
    );

    assert_eq!(
        result,
        Err(OverCapacity {
            guaranteed: 3,
            capacity: 2
        })
    );
}
