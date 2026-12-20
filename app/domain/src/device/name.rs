//! 승인을 요청한 기기의 이름.

use crate::shared::required_text;

/// 기기 이름이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum DeviceError {
    /// 이름이 비었다.
    #[error("기기 이름이 비었습니다")]
    EmptyName,
    /// 이름이 너무 길다.
    #[error("기기 이름은 40자까지 씁니다")]
    NameTooLong,
}

/// 승인을 요청한 기기의 이름(예: 컴퓨터 이름). 1~40자이고 앞뒤 공백은 지운다.
///
/// 줄바꿈 같은 제어 문자는 빈칸으로 바꾼다. 호스트 화면에 한 줄로 보여 주기 때문이다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeviceName(String);

impl DeviceName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 40;

    /// 받은 글자에서 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`DeviceError::EmptyName`], 40자를 넘으면 [`DeviceError::NameTooLong`].
    pub fn parse(input: &str) -> Result<Self, DeviceError> {
        let cleaned: String = input
            .chars()
            .map(|c| if c.is_control() { ' ' } else { c })
            .collect();
        required_text(
            &cleaned,
            Self::MAX_CHARS,
            DeviceError::EmptyName,
            DeviceError::NameTooLong,
            // NUL을 포함한 제어 글자는 위에서 공백이 되어 여기까지 오지 않는다
            DeviceError::EmptyName,
        )
        .map(DeviceName)
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
