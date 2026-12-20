//! 강의실 이름.

use super::RoomError;
use crate::shared::required_text;

/// 강의실 이름. 1~30자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RoomName(String);

impl RoomName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 30;

    /// 입력한 글자에서 강의실 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`RoomError::EmptyName`], 30자를 넘으면 [`RoomError::NameTooLong`], NUL 글자가 있으면 [`RoomError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, RoomError> {
        required_text(
            input,
            Self::MAX_CHARS,
            RoomError::EmptyName,
            RoomError::NameTooLong,
            RoomError::NameInvalidChar,
        )
        .map(RoomName)
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
