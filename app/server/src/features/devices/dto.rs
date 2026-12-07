//! 기기 승인 API의 요청·응답 JSON 모양.

use serde::{Deserialize, Serialize};
use time::Duration;
use ts_rs::TS;
use utoipa::ToSchema;

use super::repository::{DeviceRecord, OpenRequest, RequestStatus};
use crate::infra::db::timestamp_text;

/// `POST /api/approval/request` 본문.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ApprovalRequest {
    /// 이 PC의 이름. 호스트 화면에 보인다. 1~40자.
    pub name: String,
}

/// `POST /api/approval/request` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ApprovalRequestResponse {
    /// 기기 증표(16진수 64자). 허락받은 뒤에만 쓸 수 있다. 앱이 보관한다.
    pub token: String,
    /// 승인 번호 6자리. 이 PC 화면에 보여 준다.
    pub code: String,
    /// 관리자가 허락할 수 있는 남은 시간(초). BR-K15: 5분.
    #[ts(type = "number")]
    pub remaining_seconds: i64,
}

/// `POST /api/approval/start` 본문.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct StartApprovalRequest {
    /// 이 PC의 이름. 호스트 화면에 보인다. 1~40자.
    pub name: String,
    /// 이 PC가 만든 난수의 봉인(16진수 64자). 난수는 `reveal`에서 밝힌다.
    pub commitment: String,
}

/// `POST /api/approval/start` 응답. 승인 번호는 싣지 않고 두 PC가 각자 계산한다(BR-K18).
// 기기 증표가 담겨 Debug를 만들지 않는다
#[derive(Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct StartApprovalResponse {
    /// 기기 증표(16진수 64자). 허락받은 뒤에만 쓸 수 있다. 앱이 보관한다.
    pub token: String,
    /// 호스트가 낸 난수(16진수 64자).
    pub host_nonce: String,
    /// 관리자가 허락할 수 있는 남은 시간(초). BR-K15: 5분.
    #[ts(type = "number")]
    pub remaining_seconds: i64,
}

/// `POST /api/approval/reveal` 본문.
#[derive(Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct RevealApprovalRequest {
    /// 이 PC가 `start`에서 봉인한 난수(16진수 64자).
    pub nonce: String,
}

/// 승인 요청의 상태.
#[derive(Debug, Clone, Copy, Serialize, TS, ToSchema)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ApprovalStatusCode {
    Pending,
    Approved,
    Rejected,
    Expired,
}

/// `GET /api/approval/status` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ApprovalStatusResponse {
    pub status: ApprovalStatusCode,
    /// 관리자가 허락할 수 있는 남은 시간(초). 기다리는 중(`pending`)이 아니면 `null`.
    #[ts(type = "number | null")]
    pub remaining_seconds: Option<i64>,
}

impl From<RequestStatus> for ApprovalStatusResponse {
    fn from(status: RequestStatus) -> Self {
        let (status, remaining_seconds) = match status {
            RequestStatus::Pending { left } => {
                (ApprovalStatusCode::Pending, Some(seconds_rounded_up(left)))
            }
            RequestStatus::Approved => (ApprovalStatusCode::Approved, None),
            RequestStatus::Rejected => (ApprovalStatusCode::Rejected, None),
            RequestStatus::Expired => (ApprovalStatusCode::Expired, None),
        };
        ApprovalStatusResponse {
            status,
            remaining_seconds,
        }
    }
}

/// 초로 올린다. 아직 기다리는 중인데 0초로 보이지 않게 한다.
pub(super) fn seconds_rounded_up(left: Duration) -> i64 {
    left.whole_seconds() + i64::from(left.subsec_nanoseconds() > 0)
}

/// 호스트 화면의 기다리는 승인 요청 한 줄.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DeviceRequestResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    pub code: String,
    /// UTC, ISO 8601.
    pub requested_at: String,
}

impl From<OpenRequest> for DeviceRequestResponse {
    fn from(request: OpenRequest) -> Self {
        DeviceRequestResponse {
            id: request.id,
            name: request.name,
            code: request.code,
            requested_at: timestamp_text(request.requested_at),
        }
    }
}

/// `GET /api/device-requests` 응답. 먼저 온 것부터.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DeviceRequestListResponse {
    pub items: Vec<DeviceRequestResponse>,
}

/// `POST /api/device-requests/{id}/approve` 본문.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ApproveDeviceRequest {
    /// 허락하는 관리자의 PIN.
    pub pin: String,
}

/// 승인한 기기 한 줄.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DeviceResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    /// UTC, ISO 8601.
    pub approved_at: String,
    /// 허락한 직원의 이름.
    pub approved_by: String,
}

impl From<DeviceRecord> for DeviceResponse {
    fn from(record: DeviceRecord) -> Self {
        DeviceResponse {
            id: record.id,
            name: record.name,
            approved_at: timestamp_text(record.approved_at),
            approved_by: record.approved_by,
        }
    }
}

/// `GET /api/devices` 응답. 허락한 순서.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DeviceListResponse {
    pub items: Vec<DeviceResponse>,
}
