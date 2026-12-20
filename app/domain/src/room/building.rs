//! 건물(BR-R1).

use super::RoomError;
use crate::shared::required_text;

/// 건물 이름. 1~20자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuildingName(String);

impl BuildingName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 건물 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`RoomError::EmptyBuilding`], 20자를 넘으면 [`RoomError::BuildingTooLong`], NUL 글자가 있으면 [`RoomError::BuildingInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, RoomError> {
        required_text(
            input,
            Self::MAX_CHARS,
            RoomError::EmptyBuilding,
            RoomError::BuildingTooLong,
            RoomError::BuildingInvalidChar,
        )
        .map(BuildingName)
    }

    /// 건물 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
