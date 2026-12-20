//! 강좌 API의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::{CourseInput, ScheduleInput, weekday_from_number};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

use super::error::{CourseChoiceError, MissingReference, RowConflict};
use super::repository::{CourseRecord, ScheduleRecord, ScheduleRoom};
use crate::features::terms::dto::TermRequest;
use baeum_domain::{BatchConflictKind, CourseError};

/// `POST /api/terms/{termId}/courses`, `PATCH /api/courses/{id}` 본문. 확인 전이다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseRequest {
    /// BR-T8: 선택. 빼거나 `null`이면 번호가 없다(고칠 때 빼면 비운다).
    #[serde(default)]
    #[ts(optional, type = "number | null")]
    pub number: Option<i64>,
    /// 고르지 않았으면 `null`.
    #[ts(type = "number | null")]
    pub subject_id: Option<i64>,
    /// 선택. 비었거나 공백뿐이면 없음.
    pub level: Option<String>,
    /// 선택. 비었거나 공백뿐이면 없음.
    pub section: Option<String>,
    /// BR-T9: `false`면 자유 수강 강좌. 빼거나 `null`이면 신청 받는 강좌다.
    #[serde(default)]
    #[ts(optional, type = "boolean | null")]
    pub takes_applications: Option<bool>,
    /// 신청 받는 강좌의 정원. 넣지 않았으면 `null`. 자유 수강 강좌는 `null`이어야 한다.
    #[ts(type = "number | null")]
    pub capacity: Option<i64>,
    /// BR-I3: 선택. 정하지 않았으면 `null`. 고칠 때도 늘 보낸다(빼면 비운다).
    #[ts(type = "number | null")]
    pub instructor_id: Option<i64>,
    /// 화면 순서대로. 오류의 줄 번호가 이 순서를 따른다.
    pub schedules: Vec<ScheduleRequest>,
}

/// 수업 시간 한 줄.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ScheduleRequest {
    /// 1=월 … 7=일
    pub weekday: u8,
    /// HH:MM
    pub start: String,
    /// HH:MM
    pub end: String,
    /// 선택.
    #[ts(type = "number | null")]
    pub room_id: Option<i64>,
}

impl CourseRequest {
    /// 업무 규칙 확인에 넘길 모양. 요일 번호가 1~7 밖이면 `None`(화면 코드의 잘못).
    pub(super) fn as_input(&self) -> Option<CourseInput<'_>> {
        let schedules = self
            .schedules
            .iter()
            .map(|schedule| {
                Some(ScheduleInput {
                    weekday: weekday_from_number(schedule.weekday)?,
                    start: &schedule.start,
                    end: &schedule.end,
                    room_id: schedule.room_id,
                })
            })
            .collect::<Option<Vec<_>>>()?;
        Some(CourseInput {
            number: self.number,
            subject_id: self.subject_id,
            level: self.level.as_deref(),
            section: self.section.as_deref(),
            takes_applications: self.takes_applications.unwrap_or(true),
            capacity: self.capacity,
            instructor_id: self.instructor_id,
            schedules,
        })
    }
}

/// 한 번에 저장할 수 있는 가장 많은 강좌 수.
pub(super) const MAX_BATCH: usize = 50;

/// `POST /api/terms/{termId}/courses/batch` 본문. 강좌 여러 개를 모두 저장하거나 하나도 저장하지 않는다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct CourseBatchRequest {
    /// 1~50개. 화면 순서대로이고, 오류 칸 이름의 줄 번호(`items[0]`부터)가 이 순서를 따른다.
    pub items: Vec<CourseRequest>,
}

/// `POST /api/terms/{termId}/courses/batch` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CourseBatchResponse {
    /// 새 강좌의 DB id. 요청의 `items` 순서다.
    #[ts(type = "number[]")]
    pub ids: Vec<i64>,
}

/// 강좌 여러 개 저장에서 `row`번째 줄(0부터)의 칸 이름. 예: `items[1].capacity`
pub(crate) fn item_field(row: usize, field: &str) -> String {
    format!("items[{row}].{field}")
}

/// `POST /api/terms/{termId}/courses` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CreateCourseResponse {
    /// 새 강좌의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 강좌 하나. 목록의 한 줄이자 `GET`·`PATCH /api/courses/{id}` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseResponse {
    #[ts(type = "number")]
    pub id: i64,
    #[ts(type = "number")]
    pub term_id: i64,
    /// BR-T8: 강좌 번호. 없으면 `null`.
    pub number: Option<u16>,
    #[ts(type = "number")]
    pub subject_id: i64,
    pub subject_name: String,
    pub level: Option<String>,
    pub section: Option<String>,
    /// BR-T9: `false`면 자유 수강 강좌다.
    pub takes_applications: bool,
    /// 신청 받는 강좌의 정원. 자유 수강 강좌는 `null`.
    pub capacity: Option<u16>,
    /// 정하지 않았으면 `null`.
    #[ts(type = "number | null")]
    pub instructor_id: Option<i64>,
    /// 정하지 않았으면 `null`. 강사 연락처는 담지 않는다. 이름이 같은 강사는 화면이 강사 목록에서 구분한다.
    pub instructor_name: Option<String>,
    /// 요일, 시작 시각 순서.
    pub schedules: Vec<ScheduleResponse>,
}

/// 저장된 수업 시간 한 줄.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct ScheduleResponse {
    /// 1=월 … 7=일
    pub weekday: u8,
    /// HH:MM
    pub start: String,
    /// HH:MM
    pub end: String,
    /// 없으면 `null`.
    pub room: Option<ScheduleRoomResponse>,
}

/// 수업 시간에 붙은 강의실.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct ScheduleRoomResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub building: String,
    pub name: String,
}

impl From<CourseRecord> for CourseResponse {
    fn from(record: CourseRecord) -> Self {
        let (instructor_id, instructor_name) = record
            .instructor
            .map(|instructor| (instructor.id, instructor.name))
            .unzip();
        CourseResponse {
            id: record.id,
            term_id: record.term_id,
            number: record.number,
            subject_id: record.subject_id,
            subject_name: record.subject_name,
            level: record.level,
            section: record.section,
            takes_applications: record.takes_applications,
            capacity: record.capacity,
            instructor_id,
            instructor_name,
            schedules: record
                .schedules
                .into_iter()
                .map(ScheduleResponse::from)
                .collect(),
        }
    }
}

impl From<ScheduleRecord> for ScheduleResponse {
    fn from(record: ScheduleRecord) -> Self {
        ScheduleResponse {
            weekday: record.weekday.number_from_monday(),
            start: record.start.to_string(),
            end: record.end.to_string(),
            room: record.room.map(ScheduleRoomResponse::from),
        }
    }
}

impl From<ScheduleRoom> for ScheduleRoomResponse {
    fn from(room: ScheduleRoom) -> Self {
        ScheduleRoomResponse {
            id: room.id,
            building: room.building,
            name: room.name,
        }
    }
}

/// `GET /api/terms/{termId}/courses` 응답. 강좌 번호 순서이고, 번호가 없는 강좌는 그 뒤에 과목 이름, 등록 순서.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CourseListResponse {
    pub items: Vec<CourseResponse>,
}

/// `POST /api/term-setups` 본문(새 학기 준비, BR-T7). 학기 칸과 가져올 강좌를 한 층에 두어,
/// 입력 오류의 칸 이름이 학기 요청과 같다. 확인 전이다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TermSetupRequest {
    #[serde(flatten)]
    pub term: TermRequest,
    /// 강좌를 가져올 학기. 가져오지 않으면 `null`.
    #[ts(type = "number | null")]
    pub from_term_id: Option<i64>,
    /// 가져올 강좌. `fromTermId` 학기의 강좌여야 한다. 비었으면 학기만 만든다.
    #[ts(type = "number[]")]
    pub course_ids: Vec<i64>,
}

/// `POST /api/term-setups` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TermSetupResponse {
    /// 새 학기의 DB id.
    #[ts(type = "number")]
    pub term_id: i64,
    /// 가져온 강좌 수.
    #[ts(type = "number")]
    pub course_count: usize,
}

/// 가져올 강좌의 잘못은 모두 `courseIds` 칸이다.
pub(crate) fn course_choice_field_name(_: &CourseChoiceError) -> &'static str {
    "courseIds"
}

/// 오류가 난 칸의 요청 JSON 이름. 수업 시간 줄의 오류는 모두 `schedules`이고 문장에 줄 번호가 있다.
pub(crate) fn field_name(error: &CourseError) -> &'static str {
    match error {
        CourseError::NumberOutOfRange => "number",
        CourseError::MissingSubject => "subjectId",
        CourseError::LevelTooLong | CourseError::LevelInvalidChar => "level",
        CourseError::SectionTooLong | CourseError::SectionInvalidChar => "section",
        CourseError::MissingCapacity
        | CourseError::CapacityOutOfRange
        | CourseError::CapacityOnOpenCourse => "capacity",
        CourseError::NoSchedule
        | CourseError::InvalidTime { .. }
        | CourseError::EndNotAfterStart { .. }
        | CourseError::SchedulesOverlap { .. } => "schedules",
    }
}

/// 강좌 여러 개 저장에서 겹친 줄의 칸 이름. BR-T3 겹침은 강좌를 나누는 마지막 칸인 반에 붙인다.
pub(crate) fn conflict_field_name(conflict: RowConflict) -> String {
    let field = match conflict.kind() {
        BatchConflictKind::SameCourse => "section",
        BatchConflictKind::SameNumber => "number",
    };
    item_field(conflict.row(), field)
}

/// 강좌 여러 개 저장에서 겹친 줄에 보여 줄 문장. 앞 줄은 화면처럼 1부터 센다.
pub(crate) fn conflict_message(conflict: RowConflict) -> String {
    match conflict {
        RowConflict::Earlier {
            earlier,
            kind: BatchConflictKind::SameCourse,
            ..
        } => format!("{}번째 강좌와 과목·수준·반이 같습니다", earlier + 1),
        RowConflict::Earlier {
            earlier,
            kind: BatchConflictKind::SameNumber,
            ..
        } => format!("{}번째 강좌와 같은 강좌 번호입니다", earlier + 1),
        RowConflict::Existing {
            kind: BatchConflictKind::SameCourse,
            ..
        } => "이 학기에 과목·수준·반이 같은 강좌가 이미 있습니다".to_owned(),
        RowConflict::Existing {
            kind: BatchConflictKind::SameNumber,
            ..
        } => "이 학기에 같은 강좌 번호가 이미 있습니다".to_owned(),
    }
}

/// 없는 과목·강사·강의실이 어느 칸의 것인지. [`field_name`]과 같은 이름을 쓴다.
pub(crate) fn reference_field_name(missing: &MissingReference) -> &'static str {
    match missing {
        MissingReference::Subject => "subjectId",
        MissingReference::Instructor => "instructorId",
        MissingReference::Room { .. } => "schedules",
    }
}
