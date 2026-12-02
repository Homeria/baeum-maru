//! 강사 항목과 형식 확인 (BR-I1).

use crate::{Personal, PhoneNumber};

/// 강사 항목이 형식에 맞지 않는다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum InstructorError {
    /// 이름이 비었다.
    #[error("강사 이름을 입력해 주세요")]
    EmptyName,
    /// 이름이 너무 길다.
    #[error("강사 이름은 20자까지 씁니다")]
    NameTooLong,
    /// 휴대전화가 전화번호 모양이 아니다. 비었을 때도 같다.
    #[error("휴대전화는 0으로 시작하는 숫자 9~11자리입니다")]
    InvalidPhoneNumber,
    /// 메모가 너무 길다.
    #[error("메모는 200자까지 씁니다")]
    MemoTooLong,
}

/// 강사 이름. 1~20자이고 앞뒤 공백은 지운다. 이름이 같은 강사도 둘 수 있다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstructorName(String);

impl InstructorName {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 20;

    /// 입력한 글자에서 강사 이름을 만든다.
    ///
    /// # Errors
    ///
    /// 비었으면 [`InstructorError::EmptyName`], 20자를 넘으면 [`InstructorError::NameTooLong`].
    pub fn parse(input: &str) -> Result<Self, InstructorError> {
        let trimmed = input.trim();
        match trimmed.chars().count() {
            0 => Err(InstructorError::EmptyName),
            n if n > Self::MAX_CHARS => Err(InstructorError::NameTooLong),
            _ => Ok(InstructorName(trimmed.to_owned())),
        }
    }

    /// 이름 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 강사 메모. 담당 분야, 계약 형태처럼 기관마다 다른 내용을 적는다.
///
/// 200자까지이고 앞뒤 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstructorMemo(String);

impl InstructorMemo {
    /// 가장 긴 글자 수.
    pub const MAX_CHARS: usize = 200;

    /// 입력한 글자에서 메모를 만든다. 공백뿐이면 메모가 없는 것으로 보고 `None`.
    ///
    /// # Errors
    ///
    /// 200자를 넘으면 [`InstructorError::MemoTooLong`].
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::InstructorMemo;
    ///
    /// let memo = InstructorMemo::parse(" 요가 담당 ").unwrap();
    /// assert_eq!(memo.map(|memo| memo.as_str().to_owned()), Some("요가 담당".to_owned()));
    /// assert_eq!(InstructorMemo::parse("  ").unwrap(), None);
    /// ```
    pub fn parse(input: &str) -> Result<Option<Self>, InstructorError> {
        let trimmed = input.trim();
        match trimmed.chars().count() {
            0 => Ok(None),
            n if n > Self::MAX_CHARS => Err(InstructorError::MemoTooLong),
            _ => Ok(Some(InstructorMemo(trimmed.to_owned()))),
        }
    }

    /// 메모 글자.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 화면에서 받은 강사 입력. 확인 전이다.
#[derive(Debug, Clone, Copy)]
pub struct InstructorInput<'a> {
    /// 이름.
    pub name: &'a str,
    /// 휴대전화. 하이픈과 공백은 지운다.
    pub phone: &'a str,
    /// 메모. 선택.
    pub memo: Option<&'a str>,
}

/// 확인을 통과한 강사. DB에 저장하기 전의 모양이다.
///
/// 휴대전화와 메모는 [`Personal`]로 감싸 로그에 찍히지 않게 한다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewInstructor {
    name: InstructorName,
    phone: Personal<PhoneNumber>,
    memo: Option<Personal<InstructorMemo>>,
}

impl NewInstructor {
    /// 입력을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`InstructorError`]를 항목 순서(이름, 휴대전화, 메모)대로 **모두** 모아 돌려준다.
    pub fn parse(input: InstructorInput<'_>) -> Result<Self, Vec<InstructorError>> {
        let name = InstructorName::parse(input.name);
        // 형식은 회원 연락처와 같다 (BR-I1)
        let phone =
            PhoneNumber::parse(input.phone).map_err(|_| InstructorError::InvalidPhoneNumber);
        let memo = input
            .memo
            .map(InstructorMemo::parse)
            .transpose()
            .map(Option::flatten);

        match (name, phone, memo) {
            (Ok(name), Ok(phone), Ok(memo)) => Ok(NewInstructor {
                name,
                phone: Personal::new(phone),
                memo: memo.map(Personal::new),
            }),
            (name, phone, memo) => Err([name.err(), phone.err(), memo.err()]
                .into_iter()
                .flatten()
                .collect()),
        }
    }

    /// 이름.
    pub fn name(&self) -> &InstructorName {
        &self.name
    }

    /// 휴대전화.
    pub fn phone(&self) -> &Personal<PhoneNumber> {
        &self.phone
    }

    /// 메모. 없으면 `None`.
    pub fn memo(&self) -> Option<&Personal<InstructorMemo>> {
        self.memo.as_ref()
    }
}

#[cfg(test)]
mod tests;
