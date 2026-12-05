//! 추첨 한 번(BR-S6, BR-S7). 같은 대상, 시드, 버전이면 언제나 같은 결과다(BR-L2).

use super::shuffle::shuffle_v1;
use super::{LotterySeed, LotteryVersion};
use crate::course::Capacity;

/// 추첨 한 번의 결과.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LotteryDraw {
    order: Vec<i64>,
    selected_count: usize,
}

impl LotteryDraw {
    /// 뽑힌 순서대로 모든 신청 id. 화면의 신청자 목록이 이 순서로 멈춘다.
    pub fn order(&self) -> &[i64] {
        &self.order
    }

    /// 당첨된 신청. 순서의 앞에서 정원만큼.
    pub fn selected(&self) -> &[i64] {
        &self.order[..self.selected_count]
    }

    /// 대기가 된 신청. 앞에서부터 대기 순번 1, 2, 3…이다.
    pub fn waitlisted(&self) -> &[i64] {
        &self.order[self.selected_count..]
    }
}

/// 신청들을 추첨한다(BR-S7). 신청자가 정원 이하이면 모두 당첨이다(BR-S6).
///
/// `application_ids`의 순서는 결과에 영향을 주지 않는다. 방식이 먼저 id 순으로 늘어놓는다.
pub fn draw_lottery(
    application_ids: &[i64],
    capacity: Capacity,
    seed: LotterySeed,
    version: LotteryVersion,
) -> LotteryDraw {
    draw_seats(
        application_ids,
        usize::from(capacity.value()),
        seed,
        version,
    )
}

/// `seats`자리를 추첨한다. 자리 보장을 빼고 남은 자리는 0일 수 있어 [`Capacity`]가 아닌 수를 받는다.
pub(super) fn draw_seats(
    application_ids: &[i64],
    seats: usize,
    seed: LotterySeed,
    version: LotteryVersion,
) -> LotteryDraw {
    let mut order = application_ids.to_vec();
    order.sort_unstable();
    match version {
        LotteryVersion::V1 => shuffle_v1(&mut order, seed),
    }
    let selected_count = order.len().min(seats);
    LotteryDraw {
        order,
        selected_count,
    }
}

#[cfg(test)]
mod tests;
