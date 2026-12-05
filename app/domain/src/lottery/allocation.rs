//! 자리 보장과 추첨을 합친 선발(BR-S4, BR-S5, ADR 0017).

use super::draw::draw_seats;
use super::{LotteryDraw, LotterySeed, LotteryVersion};
use crate::course::Capacity;

/// 자리 보장 신청이 정원보다 많아 추첨할 수 없다(BR-S5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("자리 보장 신청 {guaranteed}건이 정원 {capacity}명보다 많습니다")]
pub struct OverCapacity {
    /// 자리 보장 신청 수.
    pub guaranteed: usize,
    /// 강좌 정원.
    pub capacity: u16,
}

/// 자리 보장과 추첨을 합친 선발 결과.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Allocation {
    guaranteed: Vec<i64>,
    draw: LotteryDraw,
}

impl Allocation {
    /// 자리 보장으로 당첨된 신청. id 순서다.
    pub fn guaranteed(&self) -> &[i64] {
        &self.guaranteed
    }

    /// 나머지 신청의 추첨 결과. 남은 자리만큼 당첨이다.
    pub fn draw(&self) -> &LotteryDraw {
        &self.draw
    }
}

/// 자리 보장 신청을 먼저 당첨시키고, 나머지 신청으로 남은 자리를 추첨한다.
///
/// BR-S4: 남은 자리 = 정원 - 자리 보장 신청 수. 남은 자리가 0이면 나머지는 모두 대기다.
/// 추첨은 [`draw_lottery`]와 같은 방식이다(ADR 0017). 두 목록에 같은 신청이 있으면 안 된다.
///
/// # Errors
///
/// BR-S5: 자리 보장 신청이 정원보다 많으면 [`OverCapacity`].
pub fn allocate(
    guaranteed_ids: &[i64],
    other_ids: &[i64],
    capacity: Capacity,
    seed: LotterySeed,
    version: LotteryVersion,
) -> Result<Allocation, OverCapacity> {
    let seats = usize::from(capacity.value());
    let remaining = seats
        .checked_sub(guaranteed_ids.len())
        .ok_or(OverCapacity {
            guaranteed: guaranteed_ids.len(),
            capacity: capacity.value(),
        })?;
    let mut guaranteed = guaranteed_ids.to_vec();
    guaranteed.sort_unstable();
    Ok(Allocation {
        guaranteed,
        draw: draw_seats(other_ids, remaining, seed, version),
    })
}

#[cfg(test)]
mod tests;
