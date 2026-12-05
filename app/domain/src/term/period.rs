//! 학기 기간(BR-T2)과 출석부 날짜 칸(BR-P13).

use std::iter;

use time::{Date, Weekday};

use super::TermError;

/// 학기 기간. 시작일과 종료일을 포함한다.
///
/// BR-T2: 종료일은 시작일보다 앞설 수 없다. 하루짜리 학기도 된다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TermPeriod {
    starts_on: Date,
    ends_on: Date,
}

impl TermPeriod {
    /// 시작일과 종료일로 기간을 만든다.
    ///
    /// # Errors
    ///
    /// 종료일이 시작일보다 앞서면 [`TermError::EndBeforeStart`].
    pub fn new(starts_on: Date, ends_on: Date) -> Result<Self, TermError> {
        if ends_on < starts_on {
            return Err(TermError::EndBeforeStart);
        }
        Ok(TermPeriod { starts_on, ends_on })
    }

    /// 시작일.
    pub fn starts_on(self) -> Date {
        self.starts_on
    }

    /// 종료일.
    pub fn ends_on(self) -> Date {
        self.ends_on
    }

    /// 기간 안에서 요일이 `weekdays` 가운데 하나인 날짜를 앞에서부터 모두 돌려준다.
    ///
    /// BR-P13: 출석부의 날짜 칸이다. 같은 요일이 `weekdays`에 여러 번 있어도 날짜마다 한 번이다.
    /// 휴일은 빼지 않는다. `weekdays`가 비었으면 빈 목록이다.
    pub fn dates_on(self, weekdays: &[Weekday]) -> Vec<Date> {
        iter::successors(Some(self.starts_on), |day| day.next_day())
            .take_while(|day| *day <= self.ends_on)
            .filter(|day| weekdays.contains(&day.weekday()))
            .collect()
    }
}

#[cfg(test)]
mod tests;
