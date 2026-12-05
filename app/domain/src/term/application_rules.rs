//! 학기의 신청 규칙 설정(BR-A1~A3).

use super::TermError;

/// BR-A3: 한 회원이 한 학기에 가질 수 있는 유효한 신청 수. 1~50.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct MaxApplications(u8);

impl MaxApplications {
    /// 가장 큰 값. 한 학기에 이보다 많이 신청할 일은 없어 잘못 친 큰 숫자를 막는다.
    pub const MAX: u8 = 50;

    /// 입력한 숫자에서 최대 신청 개수를 만든다.
    ///
    /// # Errors
    ///
    /// 1~50 밖이면 [`TermError::MaxApplicationsOutOfRange`].
    pub fn new(value: i64) -> Result<Self, TermError> {
        u8::try_from(value)
            .ok()
            .filter(|value| (1..=Self::MAX).contains(value))
            .map(MaxApplications)
            .ok_or(TermError::MaxApplicationsOutOfRange)
    }

    /// 개수.
    pub fn value(self) -> u8 {
        self.0
    }
}

/// 학기의 신청 규칙 설정 (BR-A1~A3). 같은 강좌 두 번 신청 금지(BR-A4)는 설정 없이 늘 지킨다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ApplicationRules {
    /// BR-A1: 시간 겹침 금지.
    pub time_overlap: bool,
    /// BR-A2: 같은 과목 중복 금지.
    pub same_subject: bool,
    /// BR-A3: 최대 신청 개수. `None`이면 제한 없음.
    pub max_applications: Option<MaxApplications>,
}

impl Default for ApplicationRules {
    /// 새 학기의 기본값: 둘 다 켜기, 제한 없음.
    fn default() -> Self {
        ApplicationRules {
            time_overlap: true,
            same_subject: true,
            max_applications: None,
        }
    }
}

#[cfg(test)]
mod tests;
