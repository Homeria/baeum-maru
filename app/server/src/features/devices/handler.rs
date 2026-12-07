//! 기기 승인 (BR-K14~K16, ADR 0003).
//!
//! - `/api/approval/…`: 승인받지 않은 기기가 요청하고 결과를 본다. 기기 확인 없이 받는다.
//! - `/api/device-requests/…`, `/api/devices/…`: 관리자가 허락·거절하고 승인한 기기를 관리한다.

use axum::Json;
use axum::Router;
use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{delete, get, post};
use baeum_domain::{
    APPROVAL_WINDOW, Action, ApprovalCode, ApprovalCommitment, ApprovalNonce, DeviceName,
};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::{
    ApprovalRequest, ApprovalRequestResponse, ApprovalStatusResponse, ApproveDeviceRequest,
    DeviceListResponse, DeviceRequestListResponse, DeviceRequestResponse, DeviceResponse,
    RevealApprovalRequest, StartApprovalRequest, StartApprovalResponse, seconds_rounded_up,
};
use super::error::{DecideError, RequestError};
use super::repository::{self, Exchange};
use crate::features::auth::middleware::{Client, CurrentDevice, CurrentStaff, device_token};
use crate::features::auth::repository as auth;
use crate::features::auth::service::check_pin;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse, FieldError};
use crate::infra::access_log::AccessEvent;
use crate::infra::host_certificate;
use crate::infra::secret::{self, DeviceToken};

/// 승인받지 않은 기기가 승인을 요청하고 결과를 보는 주소 (BR-K15). 기기 확인과 로그인 확인 바깥에 들어간다.
pub(crate) fn approval_routes<S>() -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route("/api/approval/request", post(request_approval))
        .route("/api/approval/start", post(start_approval))
        .route("/api/approval/reveal", post(reveal_approval))
        .route("/api/approval/status", get(approval_status))
}

/// 관리자가 승인 요청과 승인한 기기를 다루는 주소. 로그인한 요청만 받는 묶음에 들어간다 (ADR 0023).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route("/api/device-requests", get(list_device_requests))
        .route(
            "/api/device-requests/{id}/approve",
            notifies(post(approve_device), notices, ChangeKind::Device),
        )
        .route(
            "/api/device-requests/{id}/reject",
            notifies(post(reject_device), notices, ChangeKind::Device),
        )
        .route("/api/devices", get(list_devices))
        .route(
            "/api/devices/{id}",
            notifies(delete(revoke_device), notices, ChangeKind::Device),
        )
}

/// BR-K15: 이 PC의 승인을 요청한다. 기기 증표와 승인 번호를 돌려준다.
///
/// 증표는 관리자가 허락한 뒤에만 쓸 수 있다. 요청이 쏟아지지 않게 기다리는 요청 수를 제한한다.
#[utoipa::path(
    post,
    path = "/api/approval/request",
    tag = "devices",
    request_body = ApprovalRequest,
    security(()),
    responses(
        (status = 201, description = "기기 증표와 승인 번호를 줌", body = ApprovalRequestResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 422, description = "기기 이름이 틀림 (fields)", body = ErrorResponse),
        (status = 429, description = "기다리는 승인 요청이 너무 많음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn request_approval(
    State(db): State<SqlitePool>,
    body: Result<Json<ApprovalRequest>, JsonRejection>,
) -> Result<(StatusCode, Json<ApprovalRequestResponse>), ApiError> {
    let Json(request) = body?;
    let name = DeviceName::parse(&request.name).map_err(|error| invalid("name", &error))?;
    let token = DeviceToken::new().map_err(ApiError::internal)?;
    let code = secret::new_approval_code().map_err(ApiError::internal)?;
    let id = repository::request(&db, &name, &code, &token.hash(), OffsetDateTime::now_utc())
        .await
        .map_err(request_error)?;
    // 기기 이름과 번호는 남기지 않는다
    tracing::info!(request_id = id, "기기 승인 요청");
    Ok((
        StatusCode::CREATED,
        Json(ApprovalRequestResponse {
            token: token.to_hex(),
            code: code.as_str().to_owned(),
            remaining_seconds: seconds_rounded_up(APPROVAL_WINDOW),
        }),
    ))
}

fn invalid(field: &str, error: &impl ToString) -> ApiError {
    ApiError::InvalidInput(vec![FieldError {
        field: field.to_owned(),
        message: error.to_string(),
    }])
}

fn request_error(error: RequestError) -> ApiError {
    match error {
        RequestError::TooMany => ApiError::TooManyApprovalRequests,
        RequestError::Db(error) => ApiError::internal(error),
    }
}

/// BR-K15, BR-K18: 이 PC의 승인 요청을 시작한다. 기기 증표와 호스트의 난수를 돌려준다.
///
/// 이어서 `reveal`로 난수를 밝혀야 승인 번호가 정해지고 호스트 화면에 뜬다(ADR 0029).
#[utoipa::path(
    post,
    path = "/api/approval/start",
    tag = "devices",
    request_body = StartApprovalRequest,
    security(()),
    responses(
        (status = 201, description = "기기 증표와 호스트의 난수를 줌", body = StartApprovalResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 422, description = "기기 이름이나 봉인이 틀림 (fields)", body = ErrorResponse),
        (status = 429, description = "기다리는 승인 요청이 너무 많음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn start_approval(
    State(db): State<SqlitePool>,
    body: Result<Json<StartApprovalRequest>, JsonRejection>,
) -> Result<(StatusCode, Json<StartApprovalResponse>), ApiError> {
    let Json(request) = body?;
    let name = DeviceName::parse(&request.name).map_err(|error| invalid("name", &error))?;
    let commitment = ApprovalCommitment::parse(&request.commitment)
        .map_err(|error| invalid("commitment", &error))?;
    let token = DeviceToken::new().map_err(ApiError::internal)?;
    let host_nonce = secret::new_approval_nonce().map_err(ApiError::internal)?;
    let exchange = Exchange {
        commitment,
        host_nonce,
    };
    let id = repository::start(
        &db,
        &name,
        exchange,
        &token.hash(),
        OffsetDateTime::now_utc(),
    )
    .await
    .map_err(request_error)?;
    // 기기 이름과 주고받은 값은 남기지 않는다
    tracing::info!(request_id = id, "기기 승인 요청 시작");
    Ok((
        StatusCode::CREATED,
        Json(StartApprovalResponse {
            token: token.to_hex(),
            host_nonce: host_nonce.to_string(),
            remaining_seconds: seconds_rounded_up(APPROVAL_WINDOW),
        }),
    ))
}

/// BR-K18: 요청한 PC가 봉인한 난수를 밝힌다. 승인 번호가 정해져 호스트 화면에 뜬다. 성공하면 204.
///
/// 응답을 못 받아 같은 난수로 다시 보내도 번호는 같다.
#[utoipa::path(
    post,
    path = "/api/approval/reveal",
    tag = "devices",
    request_body = RevealApprovalRequest,
    security(("device" = [])),
    responses(
        (status = 204, description = "승인 번호를 정함"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 409, description = "기다리는 요청이 없거나, 봉인한 난수가 아님", body = ErrorResponse),
        (status = 422, description = "난수의 모양이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn reveal_approval(
    State(db): State<SqlitePool>,
    headers: HeaderMap,
    body: Result<Json<RevealApprovalRequest>, JsonRejection>,
) -> Result<StatusCode, ApiError> {
    let token = device_token(&headers).ok_or(ApiError::ApprovalRequestNotOpen)?;
    let Json(request) = body?;
    let nonce = ApprovalNonce::parse(&request.nonce).map_err(|error| invalid("nonce", &error))?;
    let now = OffsetDateTime::now_utc();
    let exchange = repository::open_exchange(&db, &token.hash(), now)
        .await
        .map_err(ApiError::internal)?
        .filter(|exchange| exchange.commitment == nonce.commitment())
        .ok_or(ApiError::ApprovalRequestNotOpen)?;
    let certificate = host_certificate::load_or_create(&db, now)
        .await
        .map_err(ApiError::internal)?;
    let code = ApprovalCode::agree(certificate.fingerprint(), nonce, exchange.host_nonce);
    repository::set_code(&db, &token.hash(), &code)
        .await
        .map_err(ApiError::internal)?;
    Ok(StatusCode::NO_CONTENT)
}

/// 요청에 실린 기기 증표의 승인 요청 상태.
///
/// # Errors
///
/// 증표가 없거나 그런 요청이 없으면 [`ApiError::ApprovalRequestNotOpen`].
#[utoipa::path(
    get,
    path = "/api/approval/status",
    tag = "devices",
    security(("device" = [])),
    responses(
        (status = 200, body = ApprovalStatusResponse),
        (status = 409, description = "증표가 없거나 그런 요청이 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn approval_status(
    State(db): State<SqlitePool>,
    headers: HeaderMap,
) -> Result<Json<ApprovalStatusResponse>, ApiError> {
    let token = device_token(&headers).ok_or(ApiError::ApprovalRequestNotOpen)?;
    let status = repository::request_status(&db, &token.hash(), OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::ApprovalRequestNotOpen)?;
    Ok(Json(status.into()))
}

/// 호스트 화면에 보여 줄 기다리는 승인 요청. 관리자가 호스트 PC에서만 본다.
#[utoipa::path(
    get,
    path = "/api/device-requests",
    tag = "devices",
    responses(
        (status = 200, body = DeviceRequestListResponse),
        (status = 403, description = "권한 없음, 호스트 PC가 아님", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_device_requests(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    client: Client,
) -> Result<Json<DeviceRequestListResponse>, ApiError> {
    current.require(Action::ManageDevices)?;
    client.require_host()?;
    let requests = repository::open_requests(&db, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(DeviceRequestListResponse {
        items: requests
            .into_iter()
            .map(DeviceRequestResponse::from)
            .collect(),
    }))
}

/// BR-K15: 관리자가 호스트 PC에서 PIN을 넣어 승인 요청을 허락한다. 성공하면 204(본문 없음).
#[utoipa::path(
    post,
    path = "/api/device-requests/{id}/approve",
    tag = "devices",
    params(("id" = i64, Path, description = "승인 요청 id")),
    request_body = ApproveDeviceRequest,
    responses(
        (status = 204, description = "승인함"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 401, description = "PIN이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음, 호스트 PC가 아님, 잠긴 계정", body = ErrorResponse),
        (status = 409, description = "이미 처리한 요청", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn approve_device(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    client: Client,
    device: CurrentDevice,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<ApproveDeviceRequest>, JsonRejection>,
) -> Result<StatusCode, ApiError> {
    current.require(Action::ManageDevices)?;
    client.require_host()?;
    let Path(id) = id?;
    let Json(ApproveDeviceRequest { pin }) = body?;
    let now = OffsetDateTime::now_utc();

    let account = auth::get_login_account(&db, current.id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::LoginRequired)?;
    check_pin(
        &db,
        account,
        pin,
        device.id,
        AccessEvent::DeviceApprovalFailed,
        now,
    )
    .await?;

    let device_id = repository::approve(&db, id, current.id, now)
        .await
        .map_err(decide_error)?;
    tracing::info!(staff_id = current.id, device_id, "기기 허락");
    Ok(StatusCode::NO_CONTENT)
}

/// BR-K15: 관리자가 호스트 PC에서 승인 요청을 거절한다. 성공하면 204(본문 없음).
#[utoipa::path(
    post,
    path = "/api/device-requests/{id}/reject",
    tag = "devices",
    params(("id" = i64, Path, description = "승인 요청 id")),
    responses(
        (status = 204, description = "거절함"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음, 호스트 PC가 아님", body = ErrorResponse),
        (status = 409, description = "이미 처리한 요청", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn reject_device(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    client: Client,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    current.require(Action::ManageDevices)?;
    client.require_host()?;
    let Path(id) = id?;
    repository::reject(&db, id, current.id, OffsetDateTime::now_utc())
        .await
        .map_err(decide_error)?;
    tracing::info!(staff_id = current.id, request_id = id, "기기 거절");
    Ok(StatusCode::NO_CONTENT)
}

/// BR-K16: 승인한 기기 목록. 관리자는 어느 PC에서나 본다.
#[utoipa::path(
    get,
    path = "/api/devices",
    tag = "devices",
    responses(
        (status = 200, body = DeviceListResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_devices(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
) -> Result<Json<DeviceListResponse>, ApiError> {
    current.require(Action::ManageDevices)?;
    let records = repository::list(&db).await.map_err(ApiError::internal)?;
    Ok(Json(DeviceListResponse {
        items: records.into_iter().map(DeviceResponse::from).collect(),
    }))
}

/// BR-K16: 기기 승인을 취소한다. 그 기기는 다음 요청부터 막힌다. 성공하면 204(본문 없음).
#[utoipa::path(
    delete,
    path = "/api/devices/{id}",
    tag = "devices",
    params(("id" = i64, Path, description = "기기 id")),
    responses(
        (status = 204, description = "승인을 취소함"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "기기가 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn revoke_device(
    State(db): State<SqlitePool>,
    current: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    current.require(Action::ManageDevices)?;
    let Path(id) = id?;
    let revoked = repository::revoke(&db, id, current.id, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?;
    if !revoked {
        return Err(ApiError::DeviceNotFound);
    }
    tracing::info!(staff_id = current.id, device_id = id, "기기 승인 취소");
    Ok(StatusCode::NO_CONTENT)
}

fn decide_error(error: DecideError) -> ApiError {
    match error {
        DecideError::NotOpen => ApiError::ApprovalRequestNotOpen,
        DecideError::Db(error) => ApiError::internal(error),
    }
}
