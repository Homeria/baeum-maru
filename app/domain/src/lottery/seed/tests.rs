use super::*;

#[test]
fn seed_round_trips_as_16_hex_digits() {
    let seed = LotterySeed::new(0x0123_4567_89AB_CDEF);
    assert_eq!(seed.to_hex(), "0123456789abcdef");
    assert_eq!(LotterySeed::from_hex("0123456789abcdef"), Some(seed));
    assert_eq!(LotterySeed::new(u64::MAX).to_hex(), "ffffffffffffffff");
    assert_eq!(LotterySeed::from_hex("123"), None);
    assert_eq!(LotterySeed::from_hex("+123456789abcdef"), None);
    assert_eq!(LotterySeed::from_hex("zzzzzzzzzzzzzzzz"), None);
}
