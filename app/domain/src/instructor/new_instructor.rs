//! 새 강사 입력과 확인.

use super::{InstructorError, InstructorMemo, InstructorName};
use crate::{Personal, PhoneNumber};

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
