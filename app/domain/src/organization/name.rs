//! 기관 이름(BR-O1).

use super::OrganizationError;
use crate::shared::required_text;

/// 기관 이름. 1~40자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OrganizationName(String);

impl OrganizationName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 40;

    /// 입력한 글자에서 기관 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`OrganizationError::EmptyName`], 40자를 넘으면
    /// [`OrganizationError::NameTooLong`], NUL 글자가 있으면 [`OrganizationError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, OrganizationError> {
        required_text(
            input,
            Self::MAX_CHARS,
            OrganizationError::EmptyName,
            OrganizationError::NameTooLong,
            OrganizationError::NameInvalidChar,
        )
        .map(OrganizationName)
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
