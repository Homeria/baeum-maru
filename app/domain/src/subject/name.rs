//! 과목 이름과 겹침 비교 글자(BR-J1).

use super::SubjectError;
use crate::shared::required_text;

/// 과목 이름. 1~30자이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SubjectName(String);

impl SubjectName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 30;

    /// 입력한 글자에서 과목 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`SubjectError::EmptyName`], 30자를 넘으면 [`SubjectError::NameTooLong`], NUL 글자가 있으면 [`SubjectError::NameInvalidChar`].
    pub fn parse(input: &str) -> Result<Self, SubjectError> {
        required_text(
            input,
            Self::MAX_CHARS,
            SubjectError::EmptyName,
            SubjectError::NameTooLong,
            SubjectError::NameInvalidChar,
        )
        .map(SubjectName)
    }

    /// 이름 글자. 직원이 쓴 띄어쓰기 그대로다.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// 겹침을 비교할 때 쓰는 글자. 띄어쓰기를 모두 뺀다.
    ///
    /// BR-J1: 띄어쓰기만 다른 이름은 같은 이름으로 본다.
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::SubjectName;
    ///
    /// let a = SubjectName::parse("한글교실").unwrap();
    /// let b = SubjectName::parse("한글 교실").unwrap();
    /// assert_eq!(a.key(), b.key());
    /// ```
    pub fn key(&self) -> String {
        self.0.chars().filter(|c| !c.is_whitespace()).collect()
    }
}

#[cfg(test)]
mod tests;
