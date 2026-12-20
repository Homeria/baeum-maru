//! 직원 이름과 겹침 비교 값(BR-K2).

use super::StaffError;
use crate::shared::required_text;

/// 직원 이름. 1~20자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StaffName(String);

impl StaffName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`StaffError::EmptyName`], 20자를 넘으면 [`StaffError::NameTooLong`], NUL 글자가 있으면 [`StaffError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, StaffError> {
        required_text(
            input,
            Self::MAX_CHARS,
            StaffError::EmptyName,
            StaffError::NameTooLong,
            StaffError::NameInvalidChar,
        )
        .map(StaffName)
    }

    /// 이름 글자. 쓴 띄어쓰기 그대로다.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// BR-K2: 겹침을 볼 때 쓰는 값. 띄어쓰기를 모두 뺀다.
    pub fn key(&self) -> String {
        self.0.chars().filter(|c| !c.is_whitespace()).collect()
    }
}

#[cfg(test)]
mod tests;
