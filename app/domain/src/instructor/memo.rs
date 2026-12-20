//! 강사 메모.

use super::InstructorError;
use crate::shared::optional_text;

/// 강사 메모. 담당 분야, 계약 형태처럼 기관마다 다른 내용을 적는다.
///
/// 200자까지이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstructorMemo(String);

impl InstructorMemo {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 200;

    /// 입력한 글자에서 메모를 만든다. 공백뿐이면 메모가 없는 것으로 보고 `None`.
    ///
    /// # Errors
    ///
    /// 200자를 넘으면 [`InstructorError::MemoTooLong`], NUL 글자가 있으면 [`InstructorError::MemoInvalidChar`].
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::InstructorMemo;
    ///
    /// let memo = InstructorMemo::parse(" 요가 담당 ").unwrap();
    /// assert_eq!(memo.map(|memo| memo.as_str().to_owned()), Some("요가 담당".to_owned()));
    /// assert_eq!(InstructorMemo::parse("  ").unwrap(), None);
    /// ```
    pub fn parse(input: &str) -> Result<Option<Self>, InstructorError> {
        optional_text(
            input,
            Self::MAX_CHARS,
            InstructorError::MemoTooLong,
            InstructorError::MemoInvalidChar,
        )
        .map(|text| text.map(InstructorMemo))
    }

    /// 메모 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
