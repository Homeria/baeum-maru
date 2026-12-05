//! 빈자리(BR-W1)와 추가 신청 결과(BR-X2).

use crate::course::Capacity;

/// 빈자리 수. 정원에서 당첨 수를 뺀다(BR-W1). 당첨이 정원보다 많으면 0.
pub fn open_seats(capacity: Capacity, selected: usize) -> usize {
    usize::from(capacity.value()).saturating_sub(selected)
}

/// 추가 신청이 받는 결과(BR-X2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AdditionalOutcome {
    /// 바로 당첨.
    Selected,
    /// 이 대기 순번으로 대기.
    Waitlisted(usize),
}

/// 추가 신청 하나를 받았을 때의 결과.
///
/// BR-X2: 빈자리가 있고 남은 대기자가 없으면 바로 당첨이다. 그 밖에는 지금까지 쓴 가장 큰
/// 대기 순번(`last_waitlist_number`, 쓴 적이 없으면 `None`) 다음 번호로 대기한다. 빈자리가
/// 있어도 대기자가 남아 있으면 그 사람들이 먼저다(BR-W1).
pub fn additional_outcome(
    open_seats: usize,
    waiting: usize,
    last_waitlist_number: Option<usize>,
) -> AdditionalOutcome {
    if open_seats > 0 && waiting == 0 {
        AdditionalOutcome::Selected
    } else {
        AdditionalOutcome::Waitlisted(last_waitlist_number.map_or(1, |n| n + 1))
    }
}

#[cfg(test)]
mod tests;
