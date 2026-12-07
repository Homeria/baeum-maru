//! `/api/staff`: 직원 관리 (BR-K2~K6, BR-K9, BR-K10). 관리자만 쓴다.
//!
//! 직원은 지우지 않고 사용 중지한다 (BR-K6). 그래서 지우기 주소가 없다.

use axum::Json;
use axum::Router;
use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use baeum_domain::{Action, NewStaff, Pin, Role, StaffProfile};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::field_name;
use super::dto::{
    CreateStaffRequest, CreateStaffResponse, ResetPinRequest, StaffListResponse, StaffResponse,
    UpdateStaffRequest,
};
use super::error::SaveStaffError;
use super::repository;
use super::service;
use crate::features::auth::middleware::{CurrentStaff, bearer_token};
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse, FieldError};
use crate::infra::clock::local_today;
use crate::infra::secret;

/// 직원 요청 주소. 로그인한 요청만 받는 묶음에 들어간다 (ADR 0023).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route(
            "/api/staff",
            notifies(
                get(list_staff).post(create_staff),
                notices,
                ChangeKind::Staff,
            ),
        )
        .route(
            "/api/staff/{id}",
            notifies(
                get(get_staff).patch(update_staff),
                notices,
                ChangeKind::Staff,
            ),
        )
        .route(
            "/api/staff/{id}/pin",
            notifies(post(reset_staff_pin), notices, ChangeKind::Staff),
        )
}

/// 직원을 모두 보여 준다. 사용 중인 직원 먼저, 이름 순서.
#[utoipa::path(
    get,
    path = "/api/staff",
    tag = "staff",
    responses(
        (status = 200, body = StaffListResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_staff(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
) -> Result<Json<StaffListResponse>, ApiError> {
    current.require(Action::ManageStaff)?;
    let records = repository::list(&db).await.map_err(ApiError::internal)?;
    let now = OffsetDateTime::now_utc();
    Ok(Json(StaffListResponse {
        items: records
            .into_iter()
            .map(|record| StaffResponse::new(record, now))
            .collect(),
    }))
}

/// `id`인 직원 하나를 보여 준다.
#[utoipa::path(
    get,
    path = "/api/staff/{id}",
    tag = "staff",
    params(("id" = i64, Path, description = "직원 id")),
    responses(
        (status = 200, body = StaffResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "직원이 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn get_staff(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
) -> Result<Json<StaffResponse>, ApiError> {
    current.require(Action::ManageStaff)?;
    let Path(id) = id?;
    let record = repository::get(&db, id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::StaffNotFound)?;
    Ok(Json(StaffResponse::new(record, OffsetDateTime::now_utc())))
}

/// 새 직원을 저장한다. 성공하면 201과 새 id를 돌려준다.
#[utoipa::path(
    post,
    path = "/api/staff",
    tag = "staff",
    request_body = CreateStaffRequest,
    responses(
        (status = 201, description = "저장함", body = CreateStaffResponse, headers(("location" = String, description = "새 직원의 주소"))),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 409, description = "같은 이름의 직원이 있음", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn create_staff(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    body: Result<Json<CreateStaffRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    current.require(Action::ManageStaff)?;
    let Json(request) = body?;
    let new_staff = NewStaff::parse(request.as_input(), &request.pin)
        .map_err(|errors| ApiError::invalid_input(errors, field_name))?;

    // 해시는 일부러 느려서 따로 돌린다. 새 직원을 넘겼다가 돌려받는다
    let (new_staff, pin_hash) = tokio::task::spawn_blocking(move || {
        let pin_hash = secret::hash(new_staff.pin().as_str());
        (new_staff, pin_hash)
    })
    .await
    .map_err(ApiError::internal)?;
    let pin_hash = pin_hash.map_err(ApiError::internal)?;

    let id = repository::insert(&db, &new_staff, &pin_hash, OffsetDateTime::now_utc()).await?;
    tracing::info!(staff_id = current.id, target_staff_id = id, "직원 저장");

    let location = format!("/api/staff/{id}");
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(CreateStaffResponse { id }),
    ))
}

/// `id`인 직원의 이름·역할·유효기간·사용 중지를 본문 값으로 바꾼다.
///
/// BR-K4: 관리자로 바꿀 때는 6자리 이상의 새 PIN(`pin`)이 있어야 한다. 그 직원의 로그인은 끊긴다.
/// BR-K9: 사용 중인 관리자가 하나도 남지 않게 되면 409.
#[utoipa::path(
    patch,
    path = "/api/staff/{id}",
    tag = "staff",
    params(("id" = i64, Path, description = "직원 id")),
    request_body = UpdateStaffRequest,
    responses(
        (status = 200, body = StaffResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "직원이 없음", body = ErrorResponse),
        (status = 409, description = "같은 이름의 직원이 있음, 사용 중인 관리자가 남지 않음 (BR-K9)", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림, 관리자로 바꾸는데 새 PIN이 없음 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn update_staff(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<UpdateStaffRequest>, JsonRejection>,
) -> Result<Json<StaffResponse>, ApiError> {
    current.require(Action::ManageStaff)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let profile = StaffProfile::parse(request.as_input())
        .map_err(|errors| ApiError::invalid_input(errors, field_name))?;
    let admin_pin = match request.pin.as_deref() {
        Some(pin) if profile.role() == Role::Admin => Some(
            Pin::parse(pin, Role::Admin)
                .map_err(|error| ApiError::invalid_input(vec![error], field_name))?,
        ),
        _ => None,
    };
    let admin_pin_hash = match admin_pin {
        Some(pin) => Some(hash_pin(pin).await?),
        None => None,
    };

    let today = local_today();
    let now = OffsetDateTime::now_utc();
    let record = service::update(
        &db,
        id,
        &profile,
        request.disabled,
        admin_pin_hash.as_deref(),
        today,
        now,
    )
    .await?
    .ok_or(ApiError::StaffNotFound)?;
    tracing::info!(staff_id = current.id, target_staff_id = id, "직원 고침");
    Ok(Json(StaffResponse::new(record, now)))
}

/// BR-K10: `id`인 직원의 PIN을 새로 정한다. 계정 잠금도 풀린다. 성공하면 204(본문 없음).
///
/// 그 직원의 로그인은 끊긴다. 자기 PIN이면 요청한 화면의 로그인만 남는다.
///
/// PIN 길이는 그 직원의 역할로 확인한다 (BR-K4: 관리자는 6자리 이상).
#[utoipa::path(
    post,
    path = "/api/staff/{id}/pin",
    tag = "staff",
    params(("id" = i64, Path, description = "직원 id")),
    request_body = ResetPinRequest,
    responses(
        (status = 204, description = "PIN을 새로 정함"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "직원이 없음", body = ErrorResponse),
        (status = 422, description = "PIN이 틀림 (fields, BR-K4)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn reset_staff_pin(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    headers: HeaderMap,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<ResetPinRequest>, JsonRejection>,
) -> Result<StatusCode, ApiError> {
    current.require(Action::ManageStaff)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let target = repository::get(&db, id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::StaffNotFound)?;
    let pin = Pin::parse(&request.pin, target.role)
        .map_err(|error| ApiError::invalid_input(vec![error], field_name))?;

    let pin_hash = hash_pin(pin).await?;
    let session = bearer_token(&headers).map(|token| token.hash());
    let now = OffsetDateTime::now_utc();
    let changed = service::reset_pin(&db, id, &pin_hash, session.as_ref(), now)
        .await
        .map_err(ApiError::internal)?;
    if !changed {
        return Err(ApiError::StaffNotFound);
    }
    tracing::info!(
        staff_id = current.id,
        target_staff_id = id,
        "직원 PIN 새로 정함"
    );
    Ok(StatusCode::NO_CONTENT)
}

/// PIN의 해시. 일부러 느려서 따로 돌린다.
async fn hash_pin(pin: Pin) -> Result<String, ApiError> {
    tokio::task::spawn_blocking(move || secret::hash(pin.as_str()))
        .await
        .map_err(ApiError::internal)?
        .map_err(ApiError::internal)
}

impl From<SaveStaffError> for ApiError {
    fn from(error: SaveStaffError) -> Self {
        match error {
            SaveStaffError::DuplicateName => ApiError::DuplicateStaffName,
            SaveStaffError::LastAdmin => ApiError::LastAdmin,
            SaveStaffError::AdminPinRequired => ApiError::InvalidInput(vec![FieldError {
                field: "pin".to_owned(),
                message: error.to_string(),
            }]),
            SaveStaffError::Db(error) => ApiError::internal(error),
        }
    }
}
