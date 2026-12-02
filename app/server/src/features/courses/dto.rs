//! 강좌 API의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::{CourseInput, ScheduleInput, weekday_from_number};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::repository::{CourseRecord, ScheduleRecord, ScheduleRoom};
use crate::features::terms::dto::TermRequest;

/// `POST /api/terms/{termId}/courses`, `PATCH /api/courses/{id}` 본문. 확인 전이다.
#[derive(Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseRequest {
    /// 고르지 않았으면 `null`.
    #[ts(type = "number | null")]
    pub subject_id: Option<i64>,
    /// 선택. 비었거나 공백뿐이면 없음.
    pub level: Option<String>,
    /// 선택. 비었거나 공백뿐이면 없음.
    pub section: Option<String>,
    /// 넣지 않았으면 `null`.
    #[ts(type = "number | null")]
    pub capacity: Option<i64>,
    /// BR-I3: 선택. 정하지 않았으면 `null`. 고칠 때도 늘 보낸다(빼면 비운다).
    #[ts(type = "number | null")]
    pub instructor_id: Option<i64>,
    /// 화면 순서대로. 오류의 줄 번호가 이 순서를 따른다.
    pub schedules: Vec<ScheduleRequest>,
}

/// 수업 시간 한 줄.
#[derive(Debug, Deserialize, TS)]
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
            subject_id: self.subject_id,
            level: self.level.as_deref(),
            section: self.section.as_deref(),
            capacity: self.capacity,
            instructor_id: self.instructor_id,
            schedules,
        })
    }
}

/// `POST /api/terms/{termId}/courses` 응답.
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct CreateCourseResponse {
    /// 새 강좌의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 강좌 하나. 목록의 한 줄이자 `GET`·`PATCH /api/courses/{id}` 응답.
#[derive(Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CourseResponse {
    #[ts(type = "number")]
    pub id: i64,
    #[ts(type = "number")]
    pub term_id: i64,
    #[ts(type = "number")]
    pub subject_id: i64,
    pub subject_name: String,
    pub level: Option<String>,
    pub section: Option<String>,
    pub capacity: u16,
    /// 정하지 않았으면 `null`.
    #[ts(type = "number | null")]
    pub instructor_id: Option<i64>,
    /// 정하지 않았으면 `null`.
    pub instructor_name: Option<String>,
    /// 정하지 않았거나 생년이 없으면 `null`. 이름이 같은 강사를 구분한다.
    pub instructor_birth_year: Option<i32>,
    /// 요일, 시작 시각 순서.
    pub schedules: Vec<ScheduleResponse>,
}

/// 저장된 수업 시간 한 줄.
#[derive(Debug, Serialize, TS)]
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
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct ScheduleRoomResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub building: String,
    pub name: String,
}

impl From<CourseRecord> for CourseResponse {
    fn from(record: CourseRecord) -> Self {
        CourseResponse {
            id: record.id,
            term_id: record.term_id,
            subject_id: record.subject_id,
            subject_name: record.subject_name,
            level: record.level,
            section: record.section,
            capacity: record.capacity,
            instructor_id: record.instructor.as_ref().map(|i| i.id),
            instructor_name: record.instructor.as_ref().map(|i| i.name.clone()),
            instructor_birth_year: record.instructor.as_ref().and_then(|i| i.birth_year),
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

/// `GET /api/terms/{termId}/courses` 응답. 과목 이름, 등록 순서.
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct CourseListResponse {
    pub items: Vec<CourseResponse>,
}

/// `POST /api/term-setups` 본문(새 학기 준비, BR-T7). 학기 칸과 가져올 강좌를 한 층에 두어,
/// 입력 오류의 칸 이름이 학기 요청과 같다. 확인 전이다.
#[derive(Debug, Deserialize, TS)]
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
#[derive(Debug, Serialize, TS)]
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
