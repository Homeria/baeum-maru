//! 규칙 예외(BR-A6)와 신청 삭제(BR-D3)의 사유.

use crate::shared::optional_text;

/// 사유 칸이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ReasonError {
    /// 사유가 너무 길다.
    #[error("사유는 100자까지 씁니다")]
    TooLong,
    /// 사유에 NUL 글자가 들어 있다.
    #[error("사유에는 쓸 수 없는 글자가 들어 있습니다")]
    InvalidChar,
}

/// 규칙 예외(BR-A6)나 신청 삭제(BR-D3)의 사유. 1~100자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reason(String);

impl Reason {
    const MAX_CHARS: usize = 100;

    /// 사유를 확인한다. 비었거나 공백뿐이면 `Ok(None)`.
    ///
    /// # Errors
    ///
    /// 100자를 넘으면 [`ReasonError::TooLong`], NUL 글자가 있으면 [`ReasonError::InvalidChar`].
    pub fn parse(input: &str) -> Result<Option<Self>, ReasonError> {
        optional_text(
            input,
            Self::MAX_CHARS,
            ReasonError::TooLong,
            ReasonError::InvalidChar,
        )
        .map(|text| text.map(Reason))
    }

    /// 사유 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
