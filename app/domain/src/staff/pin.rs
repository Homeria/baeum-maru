//! PIN 형식(BR-K4).

use super::{Role, StaffError};

/// 확인을 통과한 PIN. 숫자 4~8자리 (BR-K4).
///
/// 비밀이라 `Debug`로 찍어도 숫자가 보이지 않는다. DB에는 해시만 둔다 (ADR 0014).
#[derive(Clone, PartialEq, Eq)]
pub struct Pin(String);

impl Pin {
    /// 가장 짧은 자리 수.
    pub const MIN_DIGITS: usize = 4;
    /// 관리자의 가장 짧은 자리 수.
    pub const ADMIN_MIN_DIGITS: usize = 6;
    /// 가장 긴 자리 수.
    pub const MAX_DIGITS: usize = 8;

    /// `role`인 직원이 쓸 PIN을 만든다. 앞뒤 공백은 지운다.
    ///
    /// # Errors
    ///
    /// 숫자 4~8자리가 아니면 [`StaffError::InvalidPin`], 관리자인데 6자리보다 짧으면
    /// [`StaffError::AdminPinTooShort`].
    pub fn parse(input: &str, role: Role) -> Result<Self, StaffError> {
        let pin = input.trim();
        let digits = pin.len();
        if !pin.chars().all(|c| c.is_ascii_digit())
            || !(Self::MIN_DIGITS..=Self::MAX_DIGITS).contains(&digits)
        {
            return Err(StaffError::InvalidPin);
        }
        if role == Role::Admin && digits < Self::ADMIN_MIN_DIGITS {
            return Err(StaffError::AdminPinTooShort);
        }
        Ok(Pin(pin.to_owned()))
    }

    /// PIN 글자. 해시를 만들 때만 쓴다.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Debug for Pin {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Pin(***)")
    }
}

#[cfg(test)]
mod tests;
