//! 강의실 요청 처리: `/api/rooms`.

use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::get;
use axum::{Json, Router};
use baeum_domain::{Action, NewRoom};

use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::field_name;
use super::dto::{CreateRoomResponse, RoomListResponse, RoomRequest, RoomResponse};
use super::error::SaveRoomError;
use super::repository;
use crate::features::auth::middleware::CurrentStaff;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse};

/// 강의실 요청 주소. 로그인한 요청만 받는 묶음에 들어가고, 바꾸면 변경 알림을 보낸다 (ADR 0008).
///
/// 상태 `S`는 무엇이든 DB 연결 묶음(`SqlitePool`)을 꺼낼 수 있으면 된다. 그래서 이 기능은 라우터의
/// 상태 타입(`AppState`)을 몰라도 된다.
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route(
            "/api/rooms",
            notifies(get(list_rooms).post(create_room), notices, ChangeKind::Room),
        )
        .route(
            "/api/rooms/{id}",
            notifies(
                get(get_room).patch(update_room).delete(delete_room),
                notices,
                ChangeKind::Room,
            ),
        )
}

/// 강의실을 모두 보여 준다. 건물, 층, 이름 순서.
#[utoipa::path(
    get,
    path = "/api/rooms",
    tag = "rooms",
    responses(
        (status = 200, body = RoomListResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_rooms(State(db): State<SqlitePool>) -> Result<Json<RoomListResponse>, ApiError> {
    let records = repository::list(&db).await.map_err(ApiError::internal)?;
    Ok(Json(RoomListResponse {
        items: records.into_iter().map(RoomResponse::from).collect(),
    }))
}

/// `id`인 강의실 하나를 보여 준다.
#[utoipa::path(
    get,
    path = "/api/rooms/{id}",
    tag = "rooms",
    params(("id" = i64, Path, description = "강의실 id")),
    responses(
        (status = 200, body = RoomResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "강의실이(가) 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn get_room(
    State(db): State<SqlitePool>,
    id: Result<Path<i64>, PathRejection>,
) -> Result<Json<RoomResponse>, ApiError> {
    let Path(id) = id?;
    let record = repository::get(&db, id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::RoomNotFound)?;
    Ok(Json(RoomResponse::from(record)))
}

/// 새 강의실을 저장한다. 성공하면 201과 새 id를 돌려준다.
#[utoipa::path(
    post,
    path = "/api/rooms",
    tag = "rooms",
    request_body = RoomRequest,
    responses(
        (status = 201, description = "저장함", body = CreateRoomResponse, headers(("location" = String, description = "새 자원의 주소"))),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 409, description = "같은 건물에 같은 이름의 강의실이 있음 (BR-R1)", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn create_room(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    body: Result<Json<RoomRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::EditReferenceData)?;
    let Json(request) = body?;
    let room = NewRoom::parse(request.as_input())
        .map_err(|errors| ApiError::invalid_input(errors, field_name))?;
    let id = repository::insert(&db, &room, OffsetDateTime::now_utc()).await?;
    tracing::info!(staff_id = staff.id, room_id = id, "강의실 저장");

    let location = format!("/api/rooms/{id}");
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(CreateRoomResponse { id }),
    ))
}

/// `id`인 강의실의 칸을 모두 본문 값으로 바꾼다. 확인 규칙은 등록과 같다.
#[utoipa::path(
    patch,
    path = "/api/rooms/{id}",
    tag = "rooms",
    params(("id" = i64, Path, description = "강의실 id")),
    request_body = RoomRequest,
    responses(
        (status = 200, body = RoomResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "강의실이(가) 없음", body = ErrorResponse),
        (status = 409, description = "같은 건물에 같은 이름의 강의실이 있음 (BR-R1)", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn update_room(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<RoomRequest>, JsonRejection>,
) -> Result<Json<RoomResponse>, ApiError> {
    staff.require(Action::EditReferenceData)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let room = NewRoom::parse(request.as_input())
        .map_err(|errors| ApiError::invalid_input(errors, field_name))?;
    let record = repository::update(&db, id, &room, OffsetDateTime::now_utc())
        .await?
        .ok_or(ApiError::RoomNotFound)?;
    tracing::info!(staff_id = staff.id, room_id = id, "강의실 고침");
    Ok(Json(RoomResponse::from(record)))
}

/// `id`인 강의실을 지운다. 성공하면 204(본문 없음). BR-R2: 수업 시간이 쓰면 409.
#[utoipa::path(
    delete,
    path = "/api/rooms/{id}",
    tag = "rooms",
    params(("id" = i64, Path, description = "강의실 id")),
    responses(
        (status = 204, description = "지움"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "강의실이(가) 없음", body = ErrorResponse),
        (status = 409, description = "수업 시간이 쓰는 강의실 (BR-R2)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn delete_room(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    staff.require(Action::EditReferenceData)?;
    let Path(id) = id?;
    let deleted = repository::delete(&db, id)
        .await
        .map_err(|error| ApiError::from_delete(error, ApiError::RoomInUse))?;
    if !deleted {
        return Err(ApiError::RoomNotFound);
    }
    tracing::info!(staff_id = staff.id, room_id = id, "강의실 지움");
    Ok(StatusCode::NO_CONTENT)
}

impl From<SaveRoomError> for ApiError {
    fn from(error: SaveRoomError) -> Self {
        match error {
            SaveRoomError::DuplicateName => ApiError::DuplicateRoomName,
            SaveRoomError::Db(error) => ApiError::internal(error),
        }
    }
}
