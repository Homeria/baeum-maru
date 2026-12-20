//! `/api/rooms`의 요청·응답 JSON 모양과 DB·업무 규칙 타입 사이의 변환.

use baeum_domain::RoomInput;
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

use super::repository::RoomRecord;
use baeum_domain::RoomError;

/// `POST /api/rooms`, `PATCH /api/rooms/{id}` 본문. 확인 전이라 글자 그대로다.
#[derive(Debug, Deserialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct RoomRequest {
    pub name: String,
    pub building: String,
    /// 지하 1층은 `-1`. 0층은 없다. 선택.
    pub floor: Option<i32>,
}

impl RoomRequest {
    pub(super) fn as_input(&self) -> RoomInput<'_> {
        RoomInput {
            name: &self.name,
            building: &self.building,
            floor: self.floor,
        }
    }
}

/// `POST /api/rooms` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct CreateRoomResponse {
    /// 새 강의실의 DB id.
    #[ts(type = "number")]
    pub id: i64,
}

/// 강의실 하나. 목록의 한 줄이자 `GET`·`PATCH /api/rooms/{id}` 응답.
#[derive(Debug, Serialize, TS, ToSchema)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct RoomResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub building: String,
    /// 지하 1층은 `-1`. 없으면 `null`.
    pub floor: Option<i8>,
    pub name: String,
}

impl From<RoomRecord> for RoomResponse {
    fn from(record: RoomRecord) -> Self {
        RoomResponse {
            id: record.id,
            building: record.building,
            floor: record.floor,
            name: record.name,
        }
    }
}

/// `GET /api/rooms` 응답. 강의실은 적어서 쪽을 나누지 않는다.
#[derive(Debug, Serialize, TS, ToSchema)]
#[ts(export)]
pub struct RoomListResponse {
    pub items: Vec<RoomResponse>,
}

/// 오류가 난 칸의 요청 JSON 이름.
pub(crate) fn field_name(error: &RoomError) -> &'static str {
    match error {
        RoomError::EmptyName | RoomError::NameTooLong | RoomError::NameInvalidChar => "name",
        RoomError::EmptyBuilding | RoomError::BuildingTooLong | RoomError::BuildingInvalidChar => {
            "building"
        }
        RoomError::InvalidFloor => "floor",
    }
}
