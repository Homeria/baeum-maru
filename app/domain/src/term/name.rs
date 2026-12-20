//! 학기 이름.

use super::TermError;
use crate::shared::required_text;

/// 학기 이름. 1~30자이고 앞뒤 공백은 지운다. 예: 2027년 1학기
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TermName(String);

impl TermName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 30;

    /// 입력한 글자에서 학기 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`TermError::EmptyName`], 30자를 넘으면 [`TermError::NameTooLong`], NUL 글자가 있으면 [`TermError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, TermError> {
        required_text(
            input,
            Self::MAX_CHARS,
            TermError::EmptyName,
            TermError::NameTooLong,
            TermError::NameInvalidChar,
        )
        .map(TermName)
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
