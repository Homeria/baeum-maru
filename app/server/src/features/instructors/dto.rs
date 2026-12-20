//! `/api/instructors`의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::{InstructorInput, Personal};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

use super::repository::InstructorRecord;
use baeum_domain::InstructorError;

/// `POST /api/instructors`, `PATCH /api/instructors/{id}` 본문. 확인 전이다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct InstructorRequest {
    pub name: String,
    /// 필수. 하이픈과 공백은 지운다.
    pub phone: String,
    /// 선택. 200자까지. 비웠으면 `null`.
    pub memo: Option<String>,
}

impl InstructorRequest {
    pub(super) fn as_input(&self) -> InstructorInput<'_> {
        InstructorInput {
            name: &self.name,
            phone: &self.phone,
            memo: self.memo.as_deref(),
        }
    }
}

/// `POST /api/instructors` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CreateInstructorResponse {
    /// 새 강사의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 강사 하나. 목록의 한 줄이자 `GET`·`PATCH /api/instructors/{id}` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct InstructorResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    /// 숫자만(`01012345678`). 이름이 같은 강사를 구분한다.
    pub phone: String,
    /// 없으면 `null`.
    pub memo: Option<String>,
}

impl From<InstructorRecord> for InstructorResponse {
    fn from(record: InstructorRecord) -> Self {
        InstructorResponse {
            id: record.id,
            name: record.name,
            phone: record.phone.into_inner(),
            memo: record.memo.map(Personal::into_inner),
        }
    }
}

/// `GET /api/instructors` 응답. 강사는 적어서 쪽을 나누지 않는다.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct InstructorListResponse {
    pub items: Vec<InstructorResponse>,
}

/// 오류가 난 칸의 요청 JSON 이름.
pub(crate) fn field_name(error: &InstructorError) -> &'static str {
    match error {
        InstructorError::EmptyName
        | InstructorError::NameTooLong
        | InstructorError::NameInvalidChar => "name",
        InstructorError::InvalidPhoneNumber => "phone",
        InstructorError::MemoTooLong | InstructorError::MemoInvalidChar => "memo",
    }
}
