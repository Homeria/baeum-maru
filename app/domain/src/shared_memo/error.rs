//! 공용 메모 항목 오류.

/// 공용 메모가 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum SharedMemoError {
    /// 내용이 비었다. 공백뿐일 때도 같다.
    #[error("메모 내용을 입력해 주세요")]
    EmptyContent,
    /// 내용이 너무 길다.
    #[error("메모는 500자까지 씁니다")]
    ContentTooLong,
    /// 내용에 NUL 글자가 들어 있다.
    #[error("메모에는 쓸 수 없는 글자가 들어 있습니다")]
    ContentInvalidChar,
}
