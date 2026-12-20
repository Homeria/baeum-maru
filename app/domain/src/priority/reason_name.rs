//! 우선 배정 사유 이름과 겹침 비교 글자(BR-S10).

use super::PriorityError;
use crate::shared::required_text;

/// 우선 배정 사유 이름. 1~30자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PriorityReasonName(String);

impl PriorityReasonName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 30;

    /// 입력한 글자에서 사유 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`PriorityError::EmptyName`], 30자를 넘으면 [`PriorityError::NameTooLong`], NUL 글자가 있으면 [`PriorityError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, PriorityError> {
        required_text(
            input,
            Self::MAX_CHARS,
            PriorityError::EmptyName,
            PriorityError::NameTooLong,
            PriorityError::NameInvalidChar,
        )
        .map(PriorityReasonName)
    }

    /// 이름 글자. 관리자가 쓴 띄어쓰기 그대로다.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// 겹침을 비교할 때 쓰는 글자. 띄어쓰기를 모두 뺀다.
    ///
    /// BR-S10: 띄어쓰기만 다른 이름은 같은 이름으로 본다.
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::PriorityReasonName;
    ///
    /// let a = PriorityReasonName::parse("장애인 우대").unwrap();
    /// let b = PriorityReasonName::parse("장애인우대").unwrap();
    /// assert_eq!(a.key(), b.key());
    /// ```
    pub fn key(&self) -> String {
        self.0.chars().filter(|c| !c.is_whitespace()).collect()
    }
}

#[cfg(test)]
mod tests;
