//! 직원 항목 오류.

/// 직원 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum StaffError {
    /// 이름이 비었다.
    #[error("이름을 입력해 주세요")]
    EmptyName,
    /// 이름이 너무 길다.
    #[error("이름은 20자까지 씁니다")]
    NameTooLong,
    /// 이름에 NUL 글자가 들어 있다.
    #[error("이름에는 쓸 수 없는 글자가 들어 있습니다")]
    NameInvalidChar,
    /// BR-K4: PIN이 숫자 4~8자리가 아니다.
    #[error("PIN은 숫자 4~8자리입니다")]
    InvalidPin,
    /// BR-K4: 관리자 PIN이 6자리보다 짧다.
    #[error("관리자 PIN은 6자리 이상입니다")]
    AdminPinTooShort,
    /// BR-K5: 임시 직원인데 유효기간이 없다.
    #[error("임시 직원은 유효기간을 정해 주세요")]
    MissingValidUntil,
}
