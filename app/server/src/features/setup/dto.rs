//! `/api/setup`의 요청·응답 JSON 모양.
//!
//! PIN과 복구 코드가 들어 있어 `Debug`를 직접 써서 글자를 가린다.

use baeum_domain::{Role, StaffInput};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

/// `GET /api/setup` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SetupStatusResponse {
    /// 직원이 하나도 없어서 처음 설정을 해야 하면 `true`.
    pub needed: bool,
    /// 기관 이름. 로그인 전에도 보인다(BR-O2). 아직 넣지 않았으면 `null`.
    pub organization_name: Option<String>,
}

/// `POST /api/setup` 본문: 기관 이름과 첫 관리자. 확인 전이라 글자 그대로다.
#[derive(Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SetupRequest {
    /// 1~40자(BR-O1). 지금은 없어도 받는다.
    // TODO(#167): 화면이 기관 이름을 받으면 필수로 바꾼다
    #[ts(optional)]
    pub organization_name: Option<String>,
    /// 관리자 이름.
    pub name: String,
    /// 숫자 6~8자리 (관리자).
    pub pin: String,
}

impl SetupRequest {
    pub(super) fn as_input(&self) -> StaffInput<'_> {
        StaffInput {
            name: &self.name,
            role: Role::Admin,
            valid_until: None,
        }
    }
}

impl std::fmt::Debug for SetupRequest {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SetupRequest")
            .field("organization_name", &self.organization_name)
            .field("name", &self.name)
            .field("pin", &"***")
            .finish()
    }
}

/// `POST /api/setup` 응답. 복구 코드는 이때 한 번만 보여 준다 (BR-K11).
#[derive(Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SetupResponse {
    /// 4자씩 끊은 16자. 예: `K7QF-M2XA-9TRE-HW4C`
    pub recovery_code: String,
}

impl std::fmt::Debug for SetupResponse {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SetupResponse")
            .field("recovery_code", &"***")
            .finish()
    }
}
