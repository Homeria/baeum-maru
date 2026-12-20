//! 강사 항목 오류.

/// 강사 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum InstructorError {
    /// 이름이 비었다.
    #[error("강사 이름을 입력해 주세요")]
    EmptyName,
    /// 이름이 너무 길다.
    #[error("강사 이름은 20자까지 씁니다")]
    NameTooLong,
    /// 이름에 NUL 글자가 들어 있다.
    #[error("강사 이름에는 쓸 수 없는 글자가 들어 있습니다")]
    NameInvalidChar,
    /// 휴대전화가 전화번호 모양이 아니다. 비었을 때도 같다.
    #[error("휴대전화는 0으로 시작하는 숫자 9~11자리입니다")]
    InvalidPhoneNumber,
    /// 메모가 너무 길다.
    #[error("메모는 200자까지 씁니다")]
    MemoTooLong,
    /// 메모에 NUL 글자가 들어 있다.
    #[error("메모에는 쓸 수 없는 글자가 들어 있습니다")]
    MemoInvalidChar,
}
