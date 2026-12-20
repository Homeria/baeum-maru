//! 강사 이름.

use super::InstructorError;
use crate::shared::required_text;

/// 강사 이름. 1~20자이고 앞뒤 공백은 지운다. 이름이 같은 강사도 둘 수 있다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstructorName(String);

impl InstructorName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 강사 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`InstructorError::EmptyName`], 20자를 넘으면 [`InstructorError::NameTooLong`], NUL 글자가 있으면 [`InstructorError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, InstructorError> {
        required_text(
            input,
            Self::MAX_CHARS,
            InstructorError::EmptyName,
            InstructorError::NameTooLong,
            InstructorError::NameInvalidChar,
        )
        .map(InstructorName)
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
