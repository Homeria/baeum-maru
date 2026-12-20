//! 공용 메모 내용.

use super::SharedMemoError;
use crate::shared::required_text;

/// 공용 메모 내용(BR-N1). 1~500자이고 앞뒤 공백은 지운다. 줄바꿈은 그대로 둔다.
///
/// 회원 정보가 잘못 적힐 수 있어 `Debug`는 내용을 `***`로 가린다([`crate::Personal`]과 같다).
/// 어디서 `{:?}`로 찍어도 내용이 로그에 나오지 않는다.
#[derive(Clone, PartialEq, Eq)]
pub struct SharedMemoContent(String);

impl std::fmt::Debug for SharedMemoContent {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("***")
    }
}

impl SharedMemoContent {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 500;

    /// 입력한 글자에서 메모 내용을 만든다. 글자 수는 문자(char) 단위로 센다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`SharedMemoError::EmptyContent`], 500자를 넘으면 [`SharedMemoError::ContentTooLong`], NUL 글자가 있으면 [`SharedMemoError::ContentInvalidChar`].
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::SharedMemoContent;
    ///
    /// let content = SharedMemoContent::parse(" 3층 에어컨 고장\n수리 요청함 ").unwrap();
    /// assert_eq!(content.as_str(), "3층 에어컨 고장\n수리 요청함");
    /// assert!(SharedMemoContent::parse("  ").is_err());
    /// ```
    pub fn parse(input: &str) -> Result<Self, SharedMemoError> {
        required_text(
            input,
            Self::MAX_CHARS,
            SharedMemoError::EmptyContent,
            SharedMemoError::ContentTooLong,
            SharedMemoError::ContentInvalidChar,
        )
        .map(SharedMemoContent)
    }

    /// 내용 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
