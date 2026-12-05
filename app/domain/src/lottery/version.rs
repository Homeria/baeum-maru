//! 추첨 방식의 버전(ADR 0016).

/// 추첨 방식의 버전(ADR 0016). 방식을 바꾸면 새 버전을 더하고 옛 버전은 지우지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LotteryVersion {
    /// 신청 id 순 → SplitMix64 → 피셔-예이츠 섞기.
    V1,
}

impl LotteryVersion {
    /// 새 추첨에 쓰는 버전.
    pub const CURRENT: LotteryVersion = LotteryVersion::V1;

    /// 기록에 남기는 번호.
    pub fn number(self) -> i64 {
        match self {
            LotteryVersion::V1 => 1,
        }
    }

    /// [`LotteryVersion::number`]의 번호에서 버전을 찾는다. 모르는 번호면 `None`.
    pub fn from_number(number: i64) -> Option<Self> {
        match number {
            1 => Some(LotteryVersion::V1),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests;
