//! 기관 이름 고치기 요청 처리: `/api/organization` (BR-O1).

use axum::extract::FromRef;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::routing::patch;
use axum::{Json, Router};
use baeum_domain::{Action, OrganizationName};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::{OrganizationRequest, OrganizationResponse, field_name};
use super::repository;
use crate::features::auth::middleware::CurrentStaff;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse};

/// 기관 요청 주소. 로그인한 요청만 받는 묶음에 들어가고, 바꾸면 변경 알림을 보낸다 (ADR 0008).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new().route(
        "/api/organization",
        notifies(
            patch(update_organization),
            notices,
            ChangeKind::Organization,
        ),
    )
}

/// 기관 이름을 본문 값으로 바꾼다. 아직 이름이 없으면 새로 넣는다.
#[utoipa::path(
    patch,
    path = "/api/organization",
    tag = "organization",
    request_body = OrganizationRequest,
    responses(
        (status = 200, body = OrganizationResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn update_organization(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    body: Result<Json<OrganizationRequest>, JsonRejection>,
) -> Result<Json<OrganizationResponse>, ApiError> {
    staff.require(Action::EditOrganization)?;
    let Json(request) = body?;
    let name = OrganizationName::parse(&request.organization_name)
        .map_err(|error| ApiError::invalid_input(vec![error], field_name))?;
    repository::save_name(&db, &name, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?;
    tracing::info!(staff_id = staff.id, "기관 이름 고침");
    Ok(Json(OrganizationResponse::from(&name)))
}
