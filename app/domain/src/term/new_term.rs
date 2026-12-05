//! 새 학기 입력과 확인.

use time::Date;

use super::{TermError, TermName, TermPeriod};

/// 화면에서 받은 학기 입력. 확인 전이다. 날짜 칸을 비웠으면 `None`.
#[derive(Debug, Clone, Copy)]
pub struct TermInput<'a> {
    /// 학기 이름.
    pub name: &'a str,
    /// 시작일.
    pub starts_on: Option<Date>,
    /// 종료일.
    pub ends_on: Option<Date>,
}

/// 확인을 통과한 학기. DB에 저장하기 전의 모양이다.
///
/// BR-T1: 이름 겹침은 DB가 막는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewTerm {
    name: TermName,
    period: TermPeriod,
}

impl NewTerm {
    /// 입력을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`TermError`]를 항목 순서(이름, 시작일, 종료일)대로 **모두** 모아 돌려준다.
    /// 두 날짜가 다 있을 때만 앞뒤를 비교한다.
    pub fn parse(input: TermInput<'_>) -> Result<Self, Vec<TermError>> {
        let name = TermName::parse(input.name);
        let period = match (input.starts_on, input.ends_on) {
            (Some(starts_on), Some(ends_on)) => {
                TermPeriod::new(starts_on, ends_on).map_err(|error| vec![error])
            }
            (starts_on, ends_on) => Err([
                starts_on.is_none().then_some(TermError::MissingStart),
                ends_on.is_none().then_some(TermError::MissingEnd),
            ]
            .into_iter()
            .flatten()
            .collect()),
        };

        match (name, period) {
            (Ok(name), Ok(period)) => Ok(NewTerm { name, period }),
            (name, period) => Err(name
                .err()
                .into_iter()
                .chain(period.err().into_iter().flatten())
                .collect()),
        }
    }

    /// 학기 이름.
    pub fn name(&self) -> &TermName {
        &self.name
    }

    /// 학기 기간.
    pub fn period(&self) -> TermPeriod {
        self.period
    }
}

#[cfg(test)]
mod tests;
