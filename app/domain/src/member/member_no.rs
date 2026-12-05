//! 회원번호.

use super::MemberError;

/// 기관이 회원에게 붙인 번호. 글자로 다뤄서 앞자리 0을 지킨다.
///
/// 숫자, 영문, 하이픈으로 1~20자다. 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MemberNo(String);

impl MemberNo {
    /// 가장 긴 길이.
    pub const MAX_LEN: usize = 20;

    /// 입력한 글자에서 회원번호를 만든다.
    ///
    /// # Errors
    ///
    /// 형식이 맞지 않으면 [`MemberError::InvalidMemberNo`].
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::MemberNo;
    ///
    /// assert_eq!(MemberNo::parse(" 00123 ").unwrap().as_str(), "00123");
    /// assert!(MemberNo::parse("12 34").is_err());
    /// ```
    pub fn parse(input: &str) -> Result<Self, MemberError> {
        let trimmed = input.trim();
        let allowed = trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-');
        if allowed && (1..=Self::MAX_LEN).contains(&trimmed.len()) {
            Ok(MemberNo(trimmed.to_owned()))
        } else {
            Err(MemberError::InvalidMemberNo)
        }
    }

    /// 회원번호 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests;
