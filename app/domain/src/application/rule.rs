//! 신청 규칙 종류와 예외를 줄 수 있는지(BR-A7).

/// 신청을 받을 때 확인하는 규칙.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum ApplicationRule {
    /// BR-A4: 같은 회원이 같은 강좌에 유효한 신청을 두 건 가질 수 없다.
    NoDuplicate,
    /// BR-A1: 수업 시간이 하나라도 겹치는 강좌는 함께 신청할 수 없다.
    NoTimeOverlap,
    /// BR-A2: 같은 학기에 같은 과목은 하나만 신청할 수 있다.
    NoSameSubject,
    /// BR-A3: 한 학기에 가진 유효한 신청 수는 정해진 개수를 넘을 수 없다.
    MaxApplications,
}

impl ApplicationRule {
    /// 모든 규칙.
    pub const ALL: [ApplicationRule; 4] = [
        ApplicationRule::NoDuplicate,
        ApplicationRule::NoTimeOverlap,
        ApplicationRule::NoSameSubject,
        ApplicationRule::MaxApplications,
    ];

    /// DB와 API에서 쓰는 이름.
    pub fn code(self) -> &'static str {
        match self {
            ApplicationRule::NoDuplicate => "no_duplicate",
            ApplicationRule::NoTimeOverlap => "no_time_overlap",
            ApplicationRule::NoSameSubject => "no_same_subject",
            ApplicationRule::MaxApplications => "max_applications",
        }
    }

    /// [`ApplicationRule::code`]의 이름에서 규칙을 찾는다. 모르는 이름이면 `None`.
    pub fn from_code(code: &str) -> Option<Self> {
        ApplicationRule::ALL
            .into_iter()
            .find(|rule| rule.code() == code)
    }

    /// 직원이 사유를 적으면 이 규칙을 어긴 신청도 받을 수 있는지(BR-A6).
    /// BR-A4는 예외를 줄 수 없다(BR-A7).
    pub fn can_override(self) -> bool {
        !matches!(self, ApplicationRule::NoDuplicate)
    }
}

#[cfg(test)]
mod tests;
