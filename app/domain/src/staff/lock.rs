//! PIN 틀림과 계정 잠금(BR-K7), 화면 잠금(BR-K8), PIN 확인 거절 문장.

use time::{Duration, OffsetDateTime};

/// BR-K7: 연속으로 틀리면 계정을 잠그는 횟수.
pub const MAX_FAILED_PINS: u32 = 5;

/// BR-K7: 계정을 잠그는 시간.
pub const ACCOUNT_LOCK: Duration = Duration::minutes(5);

/// BR-K8: 요청이 없으면 세션을 잠그는 시간.
pub const SCREEN_LOCK: Duration = Duration::minutes(10);

/// BR-K7: `locked_until`까지 잠긴 계정이 `now`에도 잠겨 있는지. 그 시각이 되면 풀린다.
pub fn is_account_locked(locked_until: Option<OffsetDateTime>, now: OffsetDateTime) -> bool {
    locked_until.is_some_and(|until| now < until)
}

/// BR-K8: 마지막 요청이 `last_seen_at`인 세션이 `now`에 잠겼는지. 10분이 되면 잠긴다.
pub fn is_screen_locked(last_seen_at: OffsetDateTime, now: OffsetDateTime) -> bool {
    now - last_seen_at >= SCREEN_LOCK
}

/// PIN을 틀린 뒤의 계정 상태.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FailedPin {
    /// 새로 센 연속 틀린 횟수. 잠그면 0으로 돌아간다.
    pub failed_count: u32,
    /// 잠갔으면 풀리는 시각.
    pub locked_until: Option<OffsetDateTime>,
}

/// BR-K7: 지금까지 `failed_count`번 틀린 계정이 `now`에 또 틀렸다.
/// 5번째면 5분 잠그고 횟수를 0으로 돌린다.
pub fn record_failed_pin(failed_count: u32, now: OffsetDateTime) -> FailedPin {
    let failed_count = failed_count + 1;
    if failed_count >= MAX_FAILED_PINS {
        FailedPin {
            failed_count: 0,
            locked_until: Some(now + ACCOUNT_LOCK),
        }
    } else {
        FailedPin {
            failed_count,
            locked_until: None,
        }
    }
}

/// PIN 확인을 거절했다 (BR-K5~K7). 서버 응답과 앱 명령이 같은 문장을 쓴다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum PinRefusal {
    /// PIN이 틀렸다.
    #[error("{}", self.message())]
    WrongPin,
    /// BR-K7: PIN을 5번 연속 틀려 계정이 잠겼다.
    #[error("{}", self.message())]
    AccountLocked,
    /// BR-K5, BR-K6: 사용 중지했거나 유효기간이 지난 계정이다.
    #[error("{}", self.message())]
    AccountUnavailable,
    /// DB를 읽거나 쓰지 못했다. 원인은 로그에 남겼다.
    #[error("{}", self.message())]
    Internal,
}

impl PinRefusal {
    /// 화면에 보여 줄 문장. 서버 응답과 Tauri 명령이 같은 문장을 쓴다.
    pub fn message(self) -> &'static str {
        match self {
            PinRefusal::WrongPin => "PIN이 맞지 않습니다. 5번 연속 틀리면 5분 동안 잠깁니다",
            PinRefusal::AccountLocked => {
                "PIN을 5번 연속 틀려 잠겼습니다. 5분이 지나면 다시 할 수 있습니다"
            }
            PinRefusal::AccountUnavailable => {
                "사용 중지했거나 유효기간이 지난 계정입니다. 관리자에게 물어 주세요"
            }
            PinRefusal::Internal => "PIN을 확인하지 못했습니다",
        }
    }
}

#[cfg(test)]
mod tests;
