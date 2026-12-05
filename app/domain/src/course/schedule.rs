//! 수업 시간: 시각, 요일, 한 줄, 줄끼리 겹침(BR-T4).

use time::Weekday;

use super::CourseError;

/// 하루 안의 시각. 자정부터 센 분으로 담는다 (10:00은 600).
///
/// 분으로 두면 겹침 비교가 숫자 비교 하나로 끝난다.
///
/// # Examples
///
/// ```
/// use baeum_domain::ClassTime;
///
/// let time = ClassTime::parse("10:30").unwrap();
/// assert_eq!(time.minutes(), 630);
/// assert_eq!(time.to_string(), "10:30");
/// ```
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct ClassTime(u16);

impl ClassTime {
    /// `HH:MM` 글자(00:00~23:59)에서 시각을 만든다. 모양이 틀리면 `None`.
    pub fn parse(input: &str) -> Option<Self> {
        let (hour, minute) = input.trim().split_once(':')?;
        if hour.len() != 2 || minute.len() != 2 {
            return None;
        }
        let hour: u16 = hour.parse().ok()?;
        let minute: u16 = minute.parse().ok()?;
        (hour < 24 && minute < 60).then_some(ClassTime(hour * 60 + minute))
    }

    /// 자정부터 센 분에서 시각을 만든다. 하루(1440분)를 넘으면 `None`.
    pub fn from_minutes(minutes: u16) -> Option<Self> {
        (minutes < 24 * 60).then_some(ClassTime(minutes))
    }

    /// 자정부터 센 분.
    pub fn minutes(self) -> u16 {
        self.0
    }
}

/// `HH:MM` 모양으로 쓴다.
impl std::fmt::Display for ClassTime {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:02}:{:02}", self.0 / 60, self.0 % 60)
    }
}

/// 수업 시간 한 줄: 요일, 시작·종료 시각, 강의실.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Schedule {
    weekday: Weekday,
    start: ClassTime,
    end: ClassTime,
    room_id: Option<i64>,
}

impl Schedule {
    /// 요일과 시각으로 수업 시간을 만든다. 강의실은 선택.
    ///
    /// BR-T4: 종료가 시작보다 늦지 않으면 `None`. 줄 번호를 붙인 오류는 [`NewCourse::parse`]가 만든다.
    pub fn new(
        weekday: Weekday,
        start: ClassTime,
        end: ClassTime,
        room_id: Option<i64>,
    ) -> Option<Self> {
        (start < end).then_some(Schedule {
            weekday,
            start,
            end,
            room_id,
        })
    }

    /// 요일.
    pub fn weekday(self) -> Weekday {
        self.weekday
    }

    /// 시작 시각.
    pub fn start(self) -> ClassTime {
        self.start
    }

    /// 종료 시각.
    pub fn end(self) -> ClassTime {
        self.end
    }

    /// 강의실 DB id. 없으면 `None`.
    pub fn room_id(self) -> Option<i64> {
        self.room_id
    }

    /// 두 수업 시간이 겹치는지. 같은 요일이고 시간이 조금이라도 겹치면 `true`.
    ///
    /// 끝나는 시각과 시작하는 시각이 같으면(10:00~11:00, 11:00~12:00) 겹치지 않는다.
    /// BR-T4(한 강좌 안)와 신청의 시간 겹침 금지(BR-A1)가 함께 쓴다.
    pub fn overlaps(self, other: Schedule) -> bool {
        self.weekday == other.weekday && self.start < other.end && other.start < self.end
    }
}

/// 요일 번호(1=월 … 7=일, ISO 8601)에서 요일을 만든다. 범위 밖이면 `None`.
///
/// DB와 JSON이 이 번호를 쓴다. 거꾸로는 [`Weekday::number_from_monday`].
///
/// # Examples
///
/// ```
/// use baeum_domain::weekday_from_number;
/// use time::Weekday;
///
/// assert_eq!(weekday_from_number(1), Some(Weekday::Monday));
/// assert_eq!(weekday_from_number(7), Some(Weekday::Sunday));
/// assert_eq!(weekday_from_number(0), None);
/// ```
pub fn weekday_from_number(number: u8) -> Option<Weekday> {
    match number {
        1..=7 => Some(Weekday::Monday.nth_next(number - 1)),
        _ => None,
    }
}

/// 화면에서 받은 수업 시간 한 줄. 시각은 확인 전 글자 그대로다.
#[derive(Debug, Clone, Copy)]
pub struct ScheduleInput<'a> {
    /// 요일.
    pub weekday: Weekday,
    /// 시작 시각 (`HH:MM`).
    pub start: &'a str,
    /// 종료 시각 (`HH:MM`).
    pub end: &'a str,
    /// 강의실 DB id. 선택.
    pub room_id: Option<i64>,
}

/// BR-T4: 줄마다 확인하고, 모두 맞으면 줄끼리 겹치는지 본다.
pub(super) fn parse_schedules(
    inputs: &[ScheduleInput<'_>],
) -> Result<Vec<Schedule>, Vec<CourseError>> {
    if inputs.is_empty() {
        return Err(vec![CourseError::NoSchedule]);
    }

    let mut schedules = Vec::with_capacity(inputs.len());
    let mut errors = Vec::new();
    for (index, input) in inputs.iter().enumerate() {
        let row = index + 1;
        let times = ClassTime::parse(input.start).zip(ClassTime::parse(input.end));
        let Some((start, end)) = times else {
            errors.push(CourseError::InvalidTime { row });
            continue;
        };
        match Schedule::new(input.weekday, start, end, input.room_id) {
            Some(schedule) => schedules.push(schedule),
            None => errors.push(CourseError::EndNotAfterStart { row }),
        }
    }
    if !errors.is_empty() {
        return Err(errors);
    }

    for (i, first) in schedules.iter().enumerate() {
        for (j, second) in schedules.iter().enumerate().skip(i + 1) {
            if first.overlaps(*second) {
                errors.push(CourseError::SchedulesOverlap {
                    first: i + 1,
                    second: j + 1,
                });
            }
        }
    }
    if errors.is_empty() {
        Ok(schedules)
    } else {
        Err(errors)
    }
}

#[cfg(test)]
mod tests;
