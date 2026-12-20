//! `/api/shared-memos`의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::SharedMemoError;
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

use super::repository::SharedMemoRecord;

/// `POST /api/shared-memos` 본문. 확인 전이다.
#[derive(Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SharedMemoRequest {
    /// 1~500자(글자 수). 앞뒤 공백은 지우고 줄바꿈은 둔다.
    pub content: String,
}

// 내용을 로그에 찍지 않게 `Debug`를 손으로 쓴다
impl std::fmt::Debug for SharedMemoRequest {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SharedMemoRequest")
            .field("content", &"***")
            .finish()
    }
}

/// `POST /api/shared-memos` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CreateSharedMemoResponse {
    /// 새 메모의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 공용 메모 하나. 목록의 한 줄이다.
#[derive(Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SharedMemoResponse {
    #[ts(type = "number")]
    pub id: i64,
    /// 쓴 직원의 이름. 사용 중지한 직원이어도 나온다.
    pub author_name: String,
    pub content: String,
    /// 쓴 시각. UTC, ISO 8601.
    pub created_at: String,
    /// 지금 로그인한 직원이 지울 수 있는지(BR-N2).
    pub can_delete: bool,
}

impl SharedMemoResponse {
    pub(super) fn new(record: SharedMemoRecord, can_delete: bool) -> Self {
        SharedMemoResponse {
            id: record.id,
            author_name: record.author_name,
            content: record.content.into_inner(),
            created_at: record.created_at,
            can_delete,
        }
    }
}

/// `GET /api/shared-memos` 응답. 쓴 지 30일이 안 된 메모만 있어 쪽을 나누지 않는다.
#[derive(Serialize, TS, ToSchema)]
#[ts(export)]
pub struct SharedMemoListResponse {
    /// 새 메모가 위. 같은 시각이면 id가 큰 쪽이 위.
    pub items: Vec<SharedMemoResponse>,
}

/// 오류가 난 칸의 요청 JSON 이름.
pub(crate) fn field_name(error: &SharedMemoError) -> &'static str {
    match error {
        SharedMemoError::EmptyContent
        | SharedMemoError::ContentTooLong
        | SharedMemoError::ContentInvalidChar => "content",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_debug_hides_content() {
        let request = SharedMemoRequest {
            content: "가짜 내용입니다".to_owned(),
        };

        assert!(!format!("{request:?}").contains("가짜 내용입니다"));
        assert!(!format!("{request:#?}").contains("가짜 내용입니다"));
    }
}
