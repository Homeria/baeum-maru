//! 회원 이름.

use super::MemberError;
use crate::shared::required_text;

/// 회원의 이름. 1~30자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MemberName(String);

impl MemberName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 30;

    /// 입력한 글자에서 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`MemberError::EmptyName`], 30자를 넘으면 [`MemberError::NameTooLong`], NUL 글자가 있으면 [`MemberError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, MemberError> {
        required_text(
            input,
            Self::MAX_CHARS,
            MemberError::EmptyName,
            MemberError::NameTooLong,
            MemberError::NameInvalidChar,
        )
        .map(MemberName)
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
