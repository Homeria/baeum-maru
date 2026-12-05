//! `/api/instructors`: 강사.

use axum::Json;
use axum::Router;
use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::get;
use baeum_domain::{Action, NewInstructor};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::field_name;
use super::dto::{
    CreateInstructorResponse, InstructorListResponse, InstructorRequest, InstructorResponse,
};
use super::repository;
use crate::features::auth::middleware::CurrentStaff;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse};

/// 강사 요청 주소. 로그인한 요청만 받는 묶음에 들어간다 (ADR 0023).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route(
            "/api/instructors",
            notifies(
                get(list_instructors).post(create_instructor),
                notices,
                ChangeKind::Instructor,
            ),
        )
        .route(
            "/api/instructors/{id}",
            // 강좌 목록이 강사 이름을 보여 주므로 강좌 알림도 보낸다
            notifies(
                notifies(
                    get(get_instructor)
                        .patch(update_instructor)
                        .delete(delete_instructor),
                    notices,
                    ChangeKind::Instructor,
                ),
                notices,
                ChangeKind::Course,
            ),
        )
}

/// 강사를 모두 보여 준다. 이름 순서.
#[utoipa::path(
    get,
    path = "/api/instructors",
    tag = "instructors",
    responses(
        (status = 200, body = InstructorListResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_instructors(
    State(db): State<SqlitePool>,
) -> Result<Json<InstructorListResponse>, ApiError> {
    let records = repository::list(&db).await.map_err(ApiError::internal)?;
    Ok(Json(InstructorListResponse {
        items: records.into_iter().map(InstructorResponse::from).collect(),
    }))
}

/// `id`인 강사 하나를 보여 준다.
#[utoipa::path(
    get,
    path = "/api/instructors/{id}",
    tag = "instructors",
    params(("id" = i64, Path, description = "강사 id")),
    responses(
        (status = 200, body = InstructorResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "강사이(가) 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn get_instructor(
    State(db): State<SqlitePool>,
    id: Result<Path<i64>, PathRejection>,
) -> Result<Json<InstructorResponse>, ApiError> {
    let Path(id) = id?;
    let record = repository::get(&db, id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::InstructorNotFound)?;
    Ok(Json(InstructorResponse::from(record)))
}

/// 새 강사를 저장한다. 성공하면 201과 새 id를 돌려준다.
#[utoipa::path(
    post,
    path = "/api/instructors",
    tag = "instructors",
    request_body = InstructorRequest,
    responses(
        (status = 201, description = "저장함", body = CreateInstructorResponse, headers(("location" = String, description = "새 자원의 주소"))),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn create_instructor(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    body: Result<Json<InstructorRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::EditReferenceData)?;
    let Json(request) = body?;
    let instructor = parse(&request)?;
    let id = repository::insert(&db, &instructor, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?;
    tracing::info!(staff_id = staff.id, instructor_id = id, "강사 저장");

    let location = format!("/api/instructors/{id}");
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(CreateInstructorResponse { id }),
    ))
}

/// `id`인 강사의 칸을 모두 본문 값으로 바꾼다. 확인 규칙은 등록과 같다.
#[utoipa::path(
    patch,
    path = "/api/instructors/{id}",
    tag = "instructors",
    params(("id" = i64, Path, description = "강사 id")),
    request_body = InstructorRequest,
    responses(
        (status = 200, body = InstructorResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "강사이(가) 없음", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn update_instructor(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<InstructorRequest>, JsonRejection>,
) -> Result<Json<InstructorResponse>, ApiError> {
    staff.require(Action::EditReferenceData)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let instructor = parse(&request)?;
    let record = repository::update(&db, id, &instructor, OffsetDateTime::now_utc())
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::InstructorNotFound)?;
    tracing::info!(staff_id = staff.id, instructor_id = id, "강사 고침");
    Ok(Json(InstructorResponse::from(record)))
}

/// `id`인 강사를 지운다. 성공하면 204(본문 없음). BR-I2: 강좌가 쓰면 409.
#[utoipa::path(
    delete,
    path = "/api/instructors/{id}",
    tag = "instructors",
    params(("id" = i64, Path, description = "강사 id")),
    responses(
        (status = 204, description = "지움"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "강사이(가) 없음", body = ErrorResponse),
        (status = 409, description = "강좌가 쓰는 강사 (BR-I2)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn delete_instructor(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    staff.require(Action::EditReferenceData)?;
    let Path(id) = id?;
    let deleted = repository::delete(&db, id)
        .await
        .map_err(|error| ApiError::from_delete(error, ApiError::InstructorInUse))?;
    if !deleted {
        return Err(ApiError::InstructorNotFound);
    }
    tracing::info!(staff_id = staff.id, instructor_id = id, "강사 지움");
    Ok(StatusCode::NO_CONTENT)
}

/// 본문을 확인한다.
fn parse(request: &InstructorRequest) -> Result<NewInstructor, ApiError> {
    NewInstructor::parse(request.as_input())
        .map_err(|errors| ApiError::invalid_input(errors, field_name))
}
