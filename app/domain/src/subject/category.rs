//! 과목 분류.

use super::SubjectError;
use crate::shared::optional_text;

/// 분류 이름. 1~20자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CategoryName(String);

impl CategoryName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 분류 이름을 만든다. 분류는 선택이라 비었으면 `None`.
    ///
    /// # Errors
    ///
    /// 20자를 넘으면 [`SubjectError::CategoryTooLong`], NUL 글자가 있으면 [`SubjectError::CategoryInvalidChar`].
    pub fn parse(input: &str) -> Result<Option<Self>, SubjectError> {
        optional_text(
            input,
            Self::MAX_CHARS,
            SubjectError::CategoryTooLong,
            SubjectError::CategoryInvalidChar,
        )
        .map(|text| text.map(CategoryName))
    }

    /// 분류 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
