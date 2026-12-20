//! 수준과 반: 같은 과목의 강좌를 나누는 선택 글자 칸.

use super::CourseError;
use crate::shared::optional_text;

/// 수준 이름. 예: 초급. 1~20자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LevelName(String);

impl LevelName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 수준을 만든다. 수준은 선택이라 비었으면 `None`.
    ///
    /// # Errors
    ///
    /// 20자를 넘으면 [`CourseError::LevelTooLong`], NUL 글자가 있으면 [`CourseError::LevelInvalidChar`].
    pub fn parse(input: &str) -> Result<Option<Self>, CourseError> {
        optional_text(
            input,
            Self::MAX_CHARS,
            CourseError::LevelTooLong,
            CourseError::LevelInvalidChar,
        )
        .map(|text| text.map(Self))
    }

    /// 수준 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 반 이름. 예: 1반. 1~20자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SectionName(String);

impl SectionName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 반을 만든다. 반은 선택이라 비었으면 `None`.
    ///
    /// # Errors
    ///
    /// 20자를 넘으면 [`CourseError::SectionTooLong`], NUL 글자가 있으면 [`CourseError::SectionInvalidChar`].
    pub fn parse(input: &str) -> Result<Option<Self>, CourseError> {
        optional_text(
            input,
            Self::MAX_CHARS,
            CourseError::SectionTooLong,
            CourseError::SectionInvalidChar,
        )
        .map(|text| text.map(Self))
    }

    /// 반 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
