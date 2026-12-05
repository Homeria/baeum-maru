//! 정원. 추첨, 대기, 명단도 쓴다.

use super::CourseError;

/// 정원. 1명부터 200명까지.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Capacity(u16);

impl Capacity {
    /// 가장 적은 정원.
    pub const MIN: u16 = 1;
    /// 가장 많은 정원.
    pub const MAX: u16 = 200;

    /// 숫자에서 정원을 만든다.
    ///
    /// # Errors
    ///
    /// 1~200 밖이면 [`CourseError::CapacityOutOfRange`].
    pub fn new(value: i64) -> Result<Self, CourseError> {
        let value = u16::try_from(value).map_err(|_| CourseError::CapacityOutOfRange)?;
        if !(Self::MIN..=Self::MAX).contains(&value) {
            return Err(CourseError::CapacityOutOfRange);
        }
        Ok(Capacity(value))
    }

    /// 사람 수.
    pub fn value(self) -> u16 {
        self.0
    }
}

#[cfg(test)]
mod tests;
