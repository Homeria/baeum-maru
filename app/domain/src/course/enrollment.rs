//! 강좌가 신청을 받는지와 정원 (BR-T9).

use super::{Capacity, CourseError};

/// 강좌가 신청을 받는지. 신청을 받는 강좌만 정원이 있다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Enrollment {
    /// 신청을 받아 정원 안에서 선발한다.
    Applications(Capacity),
    /// 자유 수강 강좌. 신청 없이 누구나 듣고 정원이 없다.
    Open,
}

impl Enrollment {
    /// 신청을 받는지와 정원 입력에서 만든다.
    ///
    /// # Errors
    ///
    /// 신청을 받는데 정원이 없으면 [`CourseError::MissingCapacity`], 범위 밖이면
    /// [`CourseError::CapacityOutOfRange`]. 자유 수강인데 정원이 있으면
    /// [`CourseError::CapacityOnOpenCourse`].
    pub fn new(takes_applications: bool, capacity: Option<i64>) -> Result<Self, CourseError> {
        match (takes_applications, capacity) {
            (true, Some(capacity)) => Capacity::new(capacity).map(Enrollment::Applications),
            (true, None) => Err(CourseError::MissingCapacity),
            (false, None) => Ok(Enrollment::Open),
            (false, Some(_)) => Err(CourseError::CapacityOnOpenCourse),
        }
    }

    /// 신청을 받는지.
    pub fn takes_applications(self) -> bool {
        matches!(self, Enrollment::Applications(_))
    }

    /// 정원. 자유 수강 강좌는 `None`.
    pub fn capacity(self) -> Option<Capacity> {
        match self {
            Enrollment::Applications(capacity) => Some(capacity),
            Enrollment::Open => None,
        }
    }
}

#[cfg(test)]
mod tests;
