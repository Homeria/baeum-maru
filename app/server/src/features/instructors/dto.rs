//! `/api/instructors`의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::InstructorInput;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::repository::InstructorRecord;

/// `POST /api/instructors`, `PATCH /api/instructors/{id}` 본문. 확인 전이다.
#[derive(Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct InstructorRequest {
    pub name: String,
    /// 선택. 1900~올해. 비웠으면 `null`.
    #[ts(type = "number | null")]
    pub birth_year: Option<i64>,
}

impl InstructorRequest {
    pub(super) fn as_input(&self) -> InstructorInput<'_> {
        InstructorInput {
            name: &self.name,
            birth_year: self.birth_year,
        }
    }
}

/// `POST /api/instructors` 응답.
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct CreateInstructorResponse {
    /// 새 강사의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 강사 하나. 목록의 한 줄이자 `GET`·`PATCH /api/instructors/{id}` 응답.
#[derive(Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct InstructorResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    /// 없으면 `null`. 이름이 같은 강사를 구분한다.
    pub birth_year: Option<i32>,
}

impl From<InstructorRecord> for InstructorResponse {
    fn from(record: InstructorRecord) -> Self {
        InstructorResponse {
            id: record.id,
            name: record.name,
            birth_year: record.birth_year,
        }
    }
}

/// `GET /api/instructors` 응답. 강사는 적어서 쪽을 나누지 않는다.
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct InstructorListResponse {
    pub items: Vec<InstructorResponse>,
}
