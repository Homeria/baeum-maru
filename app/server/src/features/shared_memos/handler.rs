//! `/api/shared-memos`: 공용 메모.

use axum::Json;
use axum::Router;
use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{delete, get};
use baeum_domain::{Action, SharedMemoContent};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::{
    CreateSharedMemoResponse, SharedMemoListResponse, SharedMemoRequest, SharedMemoResponse,
    field_name,
};
use super::error::DeleteMemoError;
use super::{repository, service};
use crate::features::auth::middleware::CurrentStaff;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse};

/// 공용 메모 요청 주소. 로그인한 요청만 받는 묶음에 들어간다 (ADR 0023).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route(
            "/api/shared-memos",
            notifies(
                get(list_shared_memos).post(create_shared_memo),
                notices,
                ChangeKind::SharedMemo,
            ),
        )
        .route(
            "/api/shared-memos/{id}",
            notifies(delete(delete_shared_memo), notices, ChangeKind::SharedMemo),
        )
}

/// 쓴 지 30일이 안 된 공용 메모를 모두 보여 준다. 새 메모가 위. BR-N3, BR-N4.
#[utoipa::path(
    get,
    path = "/api/shared-memos",
    tag = "shared-memos",
    responses(
        (status = 200, body = SharedMemoListResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_shared_memos(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
) -> Result<Json<SharedMemoListResponse>, ApiError> {
    let records = repository::list(&db, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?;
    let items = records
        .into_iter()
        .map(|record| {
            let can_delete = service::can_delete(staff, record.author_id);
            SharedMemoResponse::new(record, can_delete)
        })
        .collect();
    Ok(Json(SharedMemoListResponse { items }))
}

/// 새 공용 메모를 저장한다. 성공하면 201과 새 id를 돌려준다. BR-N1.
#[utoipa::path(
    post,
    path = "/api/shared-memos",
    tag = "shared-memos",
    request_body = SharedMemoRequest,
    responses(
        (status = 201, description = "저장함", body = CreateSharedMemoResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn create_shared_memo(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    body: Result<Json<SharedMemoRequest>, JsonRejection>,
) -> Result<(StatusCode, Json<CreateSharedMemoResponse>), ApiError> {
    staff.require(Action::WriteSharedMemos)?;
    let Json(request) = body?;
    let content = SharedMemoContent::parse(&request.content)
        .map_err(|error| ApiError::invalid_input(vec![error], field_name))?;
    let id = repository::insert(&db, staff.id, &content, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?;
    tracing::info!(staff_id = staff.id, memo_id = id, "공용 메모 저장");
    Ok((StatusCode::CREATED, Json(CreateSharedMemoResponse { id })))
}

/// `id`인 공용 메모를 지운다. 성공하면 204(본문 없음). BR-N2: 남의 메모는 관리자만 지운다.
#[utoipa::path(
    delete,
    path = "/api/shared-memos/{id}",
    tag = "shared-memos",
    params(("id" = i64, Path, description = "공용 메모 id")),
    responses(
        (status = 204, description = "지움"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "쓴 사람도 관리자도 아님 (BR-N2)", body = ErrorResponse),
        (status = 404, description = "공용 메모가 없거나 30일이 지남", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn delete_shared_memo(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    let Path(id) = id?;
    service::delete(&db, id, staff, OffsetDateTime::now_utc())
        .await
        .map_err(|error| match error {
            DeleteMemoError::NotFound => ApiError::SharedMemoNotFound,
            DeleteMemoError::NotAllowed => ApiError::NotAllowed,
            DeleteMemoError::Db(error) => ApiError::internal(error),
        })?;
    tracing::info!(staff_id = staff.id, memo_id = id, "공용 메모 지움");
    Ok(StatusCode::NO_CONTENT)
}
