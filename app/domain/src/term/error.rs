//! 학기 항목 오류.

/// 학기 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum TermError {
    /// 학기 이름이 비었다.
    #[error("학기 이름을 입력해 주세요")]
    EmptyName,
    /// 학기 이름이 너무 길다.
    #[error("학기 이름은 30자까지 씁니다")]
    NameTooLong,
    /// 학기 이름에 NUL 글자가 들어 있다.
    #[error("학기 이름에는 쓸 수 없는 글자가 들어 있습니다")]
    NameInvalidChar,
    /// 시작일이 없다.
    #[error("시작일을 입력해 주세요")]
    MissingStart,
    /// 종료일이 없다.
    #[error("종료일을 입력해 주세요")]
    MissingEnd,
    /// BR-T2: 종료일이 시작일보다 앞선다.
    #[error("종료일은 시작일과 같거나 뒤여야 합니다")]
    EndBeforeStart,
    /// BR-A3: 최대 신청 개수가 1~50 밖이다.
    #[error("최대 신청 개수는 1~50개로 정합니다")]
    MaxApplicationsOutOfRange,
}
