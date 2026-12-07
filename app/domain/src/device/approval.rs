//! 승인 요청을 허락할 수 있는 시간과 승인 번호(BR-K15).

use time::{Duration, OffsetDateTime};

/// BR-K15: 승인 요청을 허락할 수 있는 시간.
pub const APPROVAL_WINDOW: Duration = Duration::minutes(5);

/// BR-K15: `requested_at`에 온 승인 요청을 `now`부터 허락할 수 있는 남은 시간. 5분이 되면 `None`.
///
/// 시계를 뒤로 돌려 `now`가 더 이르더라도 5분을 넘지 않는다.
pub fn approval_time_left(requested_at: OffsetDateTime, now: OffsetDateTime) -> Option<Duration> {
    let left = APPROVAL_WINDOW - (now - requested_at);
    left.is_positive().then(|| left.min(APPROVAL_WINDOW))
}

/// 승인 번호(BR-K15). 숫자 6자리라 두 화면에서 눈으로 견주기 쉽다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApprovalCode(String);

impl ApprovalCode {
    /// 자리 수.
    pub const DIGITS: usize = 6;

    /// 난수에서 만든다. 앞자리가 0이어도 6자리로 채운다.
    pub fn from_random(random: u32) -> Self {
        ApprovalCode(format!("{:06}", random % 1_000_000))
    }

    /// 번호 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
