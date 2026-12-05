//! 새 회원 입력과 확인. 성별도 여기 둔다.

use time::Date;

use super::{MemberError, MemberName, MemberNo};
use crate::{Personal, PhoneNumber};

/// 성별.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gender {
    /// 남.
    Male,
    /// 여.
    Female,
}

/// 화면에서 받은 새 회원 입력. 확인 전이라 글자 그대로다.
#[derive(Debug, Clone, Copy)]
pub struct MemberInput<'a> {
    /// 회원번호.
    pub member_no: &'a str,
    /// 이름.
    pub name: &'a str,
    /// 연락처.
    pub phone_number: &'a str,
    /// 생년월일. 선택.
    pub birth_date: Option<Date>,
    /// 성별. 선택.
    pub gender: Option<Gender>,
}

/// 확인을 통과한 새 회원. DB에 저장하기 전의 모양이다.
///
/// BR-M4: 이름, 회원번호, 연락처는 반드시 있다. 생년월일과 성별은 없어도 된다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewMember {
    member_no: Personal<MemberNo>,
    name: Personal<MemberName>,
    phone_number: Personal<PhoneNumber>,
    birth_date: Option<Personal<Date>>,
    gender: Option<Personal<Gender>>,
}

impl NewMember {
    /// 입력을 모두 확인한다. `today`는 생년월일이 미래인지 볼 때 쓴다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`MemberError`]를 항목 순서대로 **모두** 모아 돌려준다.
    /// 직원이 한 번에 모든 칸을 고칠 수 있게 하려는 것이다.
    pub fn parse(input: MemberInput<'_>, today: Date) -> Result<Self, Vec<MemberError>> {
        let member_no = MemberNo::parse(input.member_no);
        let name = MemberName::parse(input.name);
        let phone_number =
            PhoneNumber::parse(input.phone_number).map_err(|_| MemberError::InvalidPhoneNumber);
        let birth_date_ok = input.birth_date.is_none_or(|date| date <= today);

        match (member_no, name, phone_number) {
            (Ok(member_no), Ok(name), Ok(phone_number)) if birth_date_ok => Ok(NewMember {
                member_no: Personal::new(member_no),
                name: Personal::new(name),
                phone_number: Personal::new(phone_number),
                birth_date: input.birth_date.map(Personal::new),
                gender: input.gender.map(Personal::new),
            }),
            (member_no, name, phone_number) => {
                let mut errors: Vec<MemberError> =
                    [member_no.err(), name.err(), phone_number.err()]
                        .into_iter()
                        .flatten()
                        .collect();
                if !birth_date_ok {
                    errors.push(MemberError::BirthDateInFuture);
                }
                Err(errors)
            }
        }
    }

    /// 회원번호.
    pub fn member_no(&self) -> &Personal<MemberNo> {
        &self.member_no
    }

    /// 이름.
    pub fn name(&self) -> &Personal<MemberName> {
        &self.name
    }

    /// 연락처.
    pub fn phone_number(&self) -> &Personal<PhoneNumber> {
        &self.phone_number
    }

    /// 생년월일.
    pub fn birth_date(&self) -> Option<&Personal<Date>> {
        self.birth_date.as_ref()
    }

    /// 성별.
    pub fn gender(&self) -> Option<&Personal<Gender>> {
        self.gender.as_ref()
    }
}

#[cfg(test)]
mod tests;
