use super::*;

#[test]
fn splitmix64_matches_published_values() {
    // 알고리즘을 만든 쪽이 공개한 시드 1234567의 처음 다섯 값
    let mut random = SplitMix64::new(1_234_567);
    let values: Vec<u64> = (0..5).map(|_| random.next()).collect();
    assert_eq!(
        values,
        [
            6_457_827_717_110_365_317,
            3_203_168_211_198_807_973,
            9_817_491_932_198_370_423,
            4_593_380_528_125_082_431,
            16_408_922_859_458_223_821,
        ]
    );
}

#[test]
fn below_never_reaches_bound() {
    let mut random = SplitMix64::new(1);
    for bound in 1..50 {
        for _ in 0..100 {
            assert!(random.below(bound) < bound);
        }
    }
}
