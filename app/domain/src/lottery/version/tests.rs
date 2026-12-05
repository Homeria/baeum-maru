use super::*;

#[test]
fn version_number_round_trips() {
    assert_eq!(LotteryVersion::CURRENT.number(), 1);
    assert_eq!(LotteryVersion::from_number(1), Some(LotteryVersion::V1));
    assert_eq!(LotteryVersion::from_number(2), None);
}
