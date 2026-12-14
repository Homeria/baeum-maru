//! 강좌 번호: 기관이 강좌마다 붙이는 정렬용 번호 (BR-T8).

use super::CourseError;

/// 강좌 번호. 1부터 9999까지. 같은 학기 안에서 겹치지 않는 것은 DB가 막는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct CourseNumber(u16);

impl CourseNumber {
    /// 가장 작은 번호.
    pub const MIN: u16 = 1;
    /// 가장 큰 번호.
    pub const MAX: u16 = 9999;

    /// 숫자에서 강좌 번호를 만든다.
    ///
    /// # Errors
    ///
    /// 1~9999 밖이면 [`CourseError::NumberOutOfRange`].
    pub fn new(value: i64) -> Result<Self, CourseError> {
        let value = u16::try_from(value).map_err(|_| CourseError::NumberOutOfRange)?;
        if !(Self::MIN..=Self::MAX).contains(&value) {
            return Err(CourseError::NumberOutOfRange);
        }
        Ok(CourseNumber(value))
    }

    /// 번호 숫자.
    pub fn value(self) -> u16 {
        self.0
    }
}

#[cfg(test)]
mod tests;
