//! 층.

use super::RoomError;

/// 층. 지하 1층은 `-1`, 3층은 `3`이다. 0층은 없다.
///
/// 숫자로 두어 지하 1층 → 1층 → 2층 순서로 바르게 정렬된다.
/// 화면에서는 "지하 1층", "3층"으로 보여 준다.
///
/// # Examples
///
/// ```
/// use baeum_domain::Floor;
///
/// assert_eq!(Floor::new(-1).unwrap().value(), -1);
/// assert!(Floor::new(0).is_err());
/// ```
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Floor(i8);

impl Floor {
    /// 가장 낮은 층 (지하 2층).
    pub const LOWEST: i8 = -2;
    /// 가장 높은 층 (5층).
    pub const HIGHEST: i8 = 5;

    /// 층 번호에서 층을 만든다.
    ///
    /// # Errors
    ///
    /// 0이거나 지하 2층~5층 밖이면 [`RoomError::InvalidFloor`].
    pub fn new(value: i32) -> Result<Self, RoomError> {
        let value = i8::try_from(value).map_err(|_| RoomError::InvalidFloor)?;
        if value == 0 || !(Self::LOWEST..=Self::HIGHEST).contains(&value) {
            return Err(RoomError::InvalidFloor);
        }
        Ok(Floor(value))
    }

    /// 층 번호.
    pub fn value(self) -> i8 {
        self.0
    }
}

#[cfg(test)]
mod tests;
