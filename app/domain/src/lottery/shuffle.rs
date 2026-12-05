//! 섞기: 피셔-예이츠와 SplitMix64 난수(ADR 0016).

use super::LotterySeed;

/// 버전 1의 섞기: 맨 끝 자리부터 앞쪽의 아무 자리와 바꾼다(피셔-예이츠).
pub(super) fn shuffle_v1(items: &mut [i64], seed: LotterySeed) {
    let mut random = SplitMix64::new(seed.0);
    for index in (1..items.len()).rev() {
        // index는 슬라이스 길이보다 작아 u64로도 usize로도 잃는 값이 없다
        let bound = index as u64 + 1;
        let other = random.below(bound) as usize;
        items.swap(index, other);
    }
}

/// SplitMix64 생성기(Steele, Lea, Flood 2014). 짧고 공개된 알고리즘이라 직접 둔다.
struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    fn new(seed: u64) -> Self {
        SplitMix64 { state: seed }
    }

    fn next(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// `0..bound`에서 고르게 하나. `bound`는 1 이상.
    ///
    /// 그냥 `next() % bound`이면 앞쪽 값이 조금 더 자주 나온다. 넘치는 구간의 값을
    /// 버리고 다시 뽑는다(거부 샘플링).
    fn below(&mut self, bound: u64) -> u64 {
        let threshold = bound.wrapping_neg() % bound;
        loop {
            let value = self.next();
            if value >= threshold {
                return value % bound;
            }
        }
    }
}

#[cfg(test)]
mod tests;
