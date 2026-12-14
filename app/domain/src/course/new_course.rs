//! 새 강좌 입력과 확인.

use super::schedule::parse_schedules;
use super::{
    CourseError, CourseNumber, Enrollment, LevelName, Schedule, ScheduleInput, SectionName,
};

/// 화면에서 받은 강좌 입력. 확인 전이다. 학기는 주소에서 따로 받는다.
#[derive(Debug, Clone)]
pub struct CourseInput<'a> {
    /// 강좌 번호. BR-T8: 선택이라 `None`이어도 된다.
    pub number: Option<i64>,
    /// 과목 DB id. 고르지 않았으면 `None`.
    pub subject_id: Option<i64>,
    /// 수준. 선택.
    pub level: Option<&'a str>,
    /// 반. 선택.
    pub section: Option<&'a str>,
    /// 신청을 받는지. BR-T9: `false`면 자유 수강 강좌다.
    pub takes_applications: bool,
    /// 정원. 넣지 않았으면 `None`. 자유 수강 강좌는 비워야 한다.
    pub capacity: Option<i64>,
    /// 강사 DB id. BR-I3: 선택이라 `None`이어도 된다.
    pub instructor_id: Option<i64>,
    /// 수업 시간 줄들. 화면 순서대로.
    pub schedules: Vec<ScheduleInput<'a>>,
}

/// 확인을 통과한 강좌. DB에 저장하기 전의 모양이다.
///
/// BR-T3·BR-T8(같은 학기 안 겹침)과 과목·강사·강의실이 있는지는 DB가 막는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewCourse {
    number: Option<CourseNumber>,
    subject_id: i64,
    level: Option<LevelName>,
    section: Option<SectionName>,
    enrollment: Enrollment,
    instructor_id: Option<i64>,
    schedules: Vec<Schedule>,
}

impl NewCourse {
    /// 입력을 모두 확인한다.
    ///
    /// # Errors
    ///
    /// 틀린 항목이 있으면 [`CourseError`]를 화면 순서(강좌 번호, 과목, 수준, 반, 신청 받는지·정원, 수업 시간)대로
    /// **모두** 모아 돌려준다. 줄끼리 겹치는지는 모든 줄이 맞을 때만 본다.
    pub fn parse(input: CourseInput<'_>) -> Result<Self, Vec<CourseError>> {
        let number = input.number.map(CourseNumber::new).transpose();
        let subject_id = input.subject_id.ok_or(CourseError::MissingSubject);
        let level = input.level.map_or(Ok(None), LevelName::parse);
        let section = input.section.map_or(Ok(None), SectionName::parse);
        let enrollment = Enrollment::new(input.takes_applications, input.capacity);
        let schedules = parse_schedules(&input.schedules);

        match (number, subject_id, level, section, enrollment, schedules) {
            (Ok(number), Ok(subject_id), Ok(level), Ok(section), Ok(enrollment), Ok(schedules)) => {
                Ok(NewCourse {
                    number,
                    subject_id,
                    level,
                    section,
                    enrollment,
                    instructor_id: input.instructor_id,
                    schedules,
                })
            }
            (number, subject_id, level, section, enrollment, schedules) => Err([
                number.err(),
                subject_id.err(),
                level.err(),
                section.err(),
                enrollment.err(),
            ]
            .into_iter()
            .flatten()
            .chain(schedules.err().into_iter().flatten())
            .collect()),
        }
    }

    /// 강좌 번호. 없으면 `None`.
    pub fn number(&self) -> Option<CourseNumber> {
        self.number
    }

    /// 강사 DB id. 없으면 `None`.
    pub fn instructor_id(&self) -> Option<i64> {
        self.instructor_id
    }

    /// 과목 DB id.
    pub fn subject_id(&self) -> i64 {
        self.subject_id
    }

    /// 수준.
    pub fn level(&self) -> Option<&LevelName> {
        self.level.as_ref()
    }

    /// 반.
    pub fn section(&self) -> Option<&SectionName> {
        self.section.as_ref()
    }

    /// 신청을 받는지와 정원.
    pub fn enrollment(&self) -> Enrollment {
        self.enrollment
    }

    /// 수업 시간. 한 줄 이상이고 서로 겹치지 않는다.
    pub fn schedules(&self) -> &[Schedule] {
        &self.schedules
    }
}

#[cfg(test)]
mod tests;
