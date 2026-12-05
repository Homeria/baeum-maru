//! 직원 계정 입력과 확인, 유효기간(BR-K5).

use time::Date;

use super::{Pin, Role, StaffError, StaffName};

/// 화면에서 받은 직원 정보. PIN은 따로 받는다. 확인 전이다.
#[derive(Debug, Clone, Copy)]
pub struct StaffInput<'a> {
    /// 이름.
    pub name: &'a str,
    /// 역할.
    pub role: Role,
    /// 유효기간(마지막 날). 임시 직원은 필수.
    pub valid_until: Option<Date>,
}

/// 확인을 통과한 직원 정보: 이름, 역할, 유효기간. 고치기에 쓰고, [`NewStaff`]가 PIN과 함께 담는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StaffProfile {
    name: StaffName,
    role: Role,
    valid_until: Option<Date>,
}

impl StaffProfile {
    /// 입력을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목을 화면 순서(이름, 유효기간)대로 **모두** 모아 돌려준다.
    pub fn parse(input: StaffInput<'_>) -> Result<Self, Vec<StaffError>> {
        let (name, valid_until) = parse_name_and_valid_until(input);
        match (name, valid_until) {
            (Ok(name), Ok(valid_until)) => Ok(StaffProfile {
                name,
                role: input.role,
                valid_until,
            }),
            (name, valid_until) => Err([name.err(), valid_until.err()]
                .into_iter()
                .flatten()
                .collect()),
        }
    }

    /// 이름.
    pub fn name(&self) -> &StaffName {
        &self.name
    }

    /// 역할.
    pub fn role(&self) -> Role {
        self.role
    }

    /// 유효기간(마지막 날). 없으면 기한 없음.
    pub fn valid_until(&self) -> Option<Date> {
        self.valid_until
    }
}

/// 확인을 통과한 새 직원. DB에 저장하기 전의 모양이다.
///
/// BR-K2(이름 겹침)는 DB가 막는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewStaff {
    profile: StaffProfile,
    pin: Pin,
}

impl NewStaff {
    /// 직원 정보와 PIN을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목을 화면 순서(이름, PIN, 유효기간)대로 **모두** 모아 돌려준다.
    pub fn parse(input: StaffInput<'_>, pin: &str) -> Result<Self, Vec<StaffError>> {
        let (name, valid_until) = parse_name_and_valid_until(input);
        let pin = Pin::parse(pin, input.role);
        match (name, pin, valid_until) {
            (Ok(name), Ok(pin), Ok(valid_until)) => Ok(NewStaff {
                profile: StaffProfile {
                    name,
                    role: input.role,
                    valid_until,
                },
                pin,
            }),
            (name, pin, valid_until) => Err([name.err(), pin.err(), valid_until.err()]
                .into_iter()
                .flatten()
                .collect()),
        }
    }

    /// 이름, 역할, 유효기간.
    pub fn profile(&self) -> &StaffProfile {
        &self.profile
    }

    /// PIN.
    pub fn pin(&self) -> &Pin {
        &self.pin
    }
}

/// 이름과 유효기간을 따로 확인한다. BR-K5: 임시 직원은 유효기간이 반드시 있다.
fn parse_name_and_valid_until(
    input: StaffInput<'_>,
) -> (
    Result<StaffName, StaffError>,
    Result<Option<Date>, StaffError>,
) {
    let name = StaffName::parse(input.name);
    let valid_until = match (input.role, input.valid_until) {
        (Role::TempStaff, None) => Err(StaffError::MissingValidUntil),
        (_, valid_until) => Ok(valid_until),
    };
    (name, valid_until)
}

/// BR-K5: 유효기간이 `today`에도 남았는지. 마지막 날까지 쓸 수 있다. 기한이 없으면 늘 남았다.
pub fn is_valid_on(valid_until: Option<Date>, today: Date) -> bool {
    valid_until.is_none_or(|last_day| today <= last_day)
}

#[cfg(test)]
mod tests;
