//! 강좌 항목 오류.

/// 강좌 항목이 형식에 맞지 않는다.
///
/// 수업 시간 오류의 `row`는 화면의 몇 번째 줄인지(1부터)다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum CourseError {
    /// 강좌 번호가 고를 수 있는 범위 밖이다.
    #[error("강좌 번호는 1부터 9999까지입니다")]
    NumberOutOfRange,
    /// 과목을 고르지 않았다.
    #[error("과목을 골라 주세요")]
    MissingSubject,
    /// 수준 이름이 너무 길다.
    #[error("수준은 20자까지 씁니다")]
    LevelTooLong,
    /// 수준에 NUL 글자가 들어 있다.
    #[error("수준에는 쓸 수 없는 글자가 들어 있습니다")]
    LevelInvalidChar,
    /// 반 이름이 너무 길다.
    #[error("반은 20자까지 씁니다")]
    SectionTooLong,
    /// 반에 NUL 글자가 들어 있다.
    #[error("반에는 쓸 수 없는 글자가 들어 있습니다")]
    SectionInvalidChar,
    /// 정원을 넣지 않았다.
    #[error("정원을 입력해 주세요")]
    MissingCapacity,
    /// 정원이 고를 수 있는 범위 밖이다.
    #[error("정원은 1명부터 200명까지입니다")]
    CapacityOutOfRange,
    /// BR-T9: 자유 수강 강좌에 정원을 넣었다.
    #[error("자유 수강 강좌는 정원을 비워 둡니다")]
    CapacityOnOpenCourse,
    /// BR-T4: 수업 시간이 한 줄도 없다.
    #[error("수업 시간을 한 줄 이상 넣어 주세요")]
    NoSchedule,
    /// 시각을 넣지 않았거나 모양이 틀렸다.
    #[error("{row}번째 수업 시간: 시작·종료 시각을 입력해 주세요")]
    InvalidTime {
        /// 몇 번째 줄인지.
        row: usize,
    },
    /// BR-T4: 종료 시각이 시작 시각보다 늦지 않다.
    #[error("{row}번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다")]
    EndNotAfterStart {
        /// 몇 번째 줄인지.
        row: usize,
    },
    /// BR-T4: 한 강좌 안의 두 줄이 겹친다.
    #[error("{first}번째와 {second}번째 수업 시간이 겹칩니다")]
    SchedulesOverlap {
        /// 앞 줄.
        first: usize,
        /// 뒤 줄.
        second: usize,
    },
}

#[cfg(test)]
mod tests;
