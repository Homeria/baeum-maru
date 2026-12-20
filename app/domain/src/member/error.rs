//! 회원 정보 항목 오류.

/// 회원 정보 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum MemberError {
    /// 회원번호에 허용하지 않는 글자가 있거나 길이가 맞지 않는다.
    #[error("회원번호는 숫자, 영문, 하이픈으로 1~20자까지 씁니다")]
    InvalidMemberNo,
    /// 이름이 비었다.
    #[error("이름을 입력해 주세요")]
    EmptyName,
    /// 이름이 너무 길다.
    #[error("이름은 30자까지 씁니다")]
    NameTooLong,
    /// 이름에 NUL 글자가 들어 있다.
    #[error("이름에는 쓸 수 없는 글자가 들어 있습니다")]
    NameInvalidChar,
    /// 연락처가 전화번호 모양이 아니다.
    #[error("연락처는 0으로 시작하는 숫자 9~11자리입니다")]
    InvalidPhoneNumber,
    /// 생년월일이 오늘보다 뒤다.
    #[error("생년월일이 오늘보다 뒤입니다")]
    BirthDateInFuture,
}
