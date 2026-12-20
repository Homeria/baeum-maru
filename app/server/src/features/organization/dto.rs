//! `/api/organization`의 요청·응답 JSON 모양.

use baeum_domain::{OrganizationError, OrganizationName};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

/// `PATCH /api/organization` 본문. 확인 전이라 글자 그대로다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct OrganizationRequest {
    /// 1~40자.
    pub organization_name: String,
}

/// `PATCH /api/organization` 응답. 저장한 값.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct OrganizationResponse {
    pub organization_name: String,
}

impl From<&OrganizationName> for OrganizationResponse {
    fn from(name: &OrganizationName) -> Self {
        OrganizationResponse {
            organization_name: name.as_str().to_owned(),
        }
    }
}

/// 오류가 난 칸의 요청 JSON 이름.
pub(crate) fn field_name(error: &OrganizationError) -> &'static str {
    match error {
        OrganizationError::EmptyName
        | OrganizationError::NameTooLong
        | OrganizationError::NameInvalidChar => "organizationName",
    }
}
