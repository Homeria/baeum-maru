//! 과목 항목 오류.

/// 과목 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum SubjectError {
    /// 과목 이름이 비었다.
    #[error("과목 이름을 입력해 주세요")]
    EmptyName,
    /// 과목 이름이 너무 길다.
    #[error("과목 이름은 30자까지 씁니다")]
    NameTooLong,
    /// 분류 이름이 너무 길다.
    #[error("분류 이름은 20자까지 씁니다")]
    CategoryTooLong,
}
