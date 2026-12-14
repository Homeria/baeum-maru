//! 강좌: 목록·등록은 `/api/terms/{termId}/courses`, 여러 개 등록은 `/api/terms/{termId}/courses/batch`,
//! 보기·고치기·지우기는 `/api/courses/{id}`,
//! 새 학기 준비(학기와 가져온 강좌를 함께)는 `/api/term-setups`.

use std::collections::HashSet;

use axum::Json;
use axum::Router;
use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection};
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use baeum_domain::{Action, BatchConflictKind, NewCourse};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::{
    CourseBatchRequest, CourseBatchResponse, CourseListResponse, CourseRequest, CourseResponse,
    CreateCourseResponse, MAX_BATCH, TermSetupRequest, TermSetupResponse,
};
use super::dto::{
    conflict_field_name, conflict_message, course_choice_field_name, field_name, item_field,
    reference_field_name,
};
use super::error::{
    CourseChoiceError, RowConflict, SaveCourseError, SaveCoursesError, TermSetupError,
};
use super::repository::{self, CourseCopy};
use crate::features::auth::middleware::CurrentStaff;
use crate::features::terms::dto::field_name as term_field_name;
use crate::features::terms::repository as terms;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse, FieldError, field_error};

/// 강좌 요청 주소. 로그인한 요청만 받는 묶음에 들어간다 (ADR 0023).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route(
            "/api/terms/{term_id}/courses",
            notifies(
                get(list_courses).post(create_course),
                notices,
                ChangeKind::Course,
            ),
        )
        .route(
            "/api/terms/{term_id}/courses/batch",
            notifies(post(create_courses), notices, ChangeKind::Course),
        )
        .route(
            "/api/courses/{id}",
            notifies(
                get(get_course).patch(update_course).delete(delete_course),
                notices,
                ChangeKind::Course,
            ),
        )
        .route(
            "/api/term-setups",
            // 학기와 강좌를 함께 저장하므로 두 알림을 다 보낸다
            notifies(
                notifies(post(setup_term), notices, ChangeKind::Term),
                notices,
                ChangeKind::Course,
            ),
        )
}

/// 학기의 강좌를 모두 보여 준다. 과목 이름, 등록 순서. 학기가 없으면 404.
#[utoipa::path(
    get,
    path = "/api/terms/{term_id}/courses",
    tag = "courses",
    params(("term_id" = i64, Path, description = "학기 id")),
    responses(
        (status = 200, body = CourseListResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "학기가 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_courses(
    State(db): State<SqlitePool>,
    term_id: Result<Path<i64>, PathRejection>,
) -> Result<Json<CourseListResponse>, ApiError> {
    let Path(term_id) = term_id?;
    terms::get(&db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    let records = repository::list(&db, term_id)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(CourseListResponse {
        items: records.into_iter().map(CourseResponse::from).collect(),
    }))
}

/// `id`인 강좌 하나를 보여 준다.
#[utoipa::path(
    get,
    path = "/api/courses/{id}",
    tag = "courses",
    params(("id" = i64, Path, description = "강좌 id")),
    responses(
        (status = 200, body = CourseResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "강좌가 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn get_course(
    State(db): State<SqlitePool>,
    id: Result<Path<i64>, PathRejection>,
) -> Result<Json<CourseResponse>, ApiError> {
    let Path(id) = id?;
    let record = repository::get(&db, id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::CourseNotFound)?;
    Ok(Json(CourseResponse::from(record)))
}

/// 학기에 새 강좌를 저장한다. 성공하면 201과 새 id를 돌려준다.
#[utoipa::path(
    post,
    path = "/api/terms/{term_id}/courses",
    tag = "courses",
    params(("term_id" = i64, Path, description = "학기 id")),
    request_body = CourseRequest,
    responses(
        (status = 201, description = "저장함", body = CreateCourseResponse, headers(("location" = String, description = "새 강좌의 주소"))),
        (status = 400, description = "본문이나 주소의 모양이 틀림, 요일 번호가 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "학기가 없음", body = ErrorResponse),
        (status = 409, description = "과목·수준·반이 같은 강좌가 있음 (BR-T3)", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림, 없는 과목·강의실·강사 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn create_course(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    term_id: Result<Path<i64>, PathRejection>,
    body: Result<Json<CourseRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::EditCourses)?;
    let Path(term_id) = term_id?;
    let Json(request) = body?;
    let course = parse(&request)?;
    let id = repository::insert(&db, term_id, &course, OffsetDateTime::now_utc()).await?;
    tracing::info!(staff_id = staff.id, term_id, course_id = id, "강좌 저장");

    let location = format!("/api/courses/{id}");
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(CreateCourseResponse { id }),
    ))
}

/// 학기에 강좌 여러 개를 모두 저장하거나 하나도 저장하지 않는다. 성공하면 201과 새 id들(요청 순서).
///
/// 확인 규칙은 강좌 하나 등록과 같고, 요청 안의 강좌끼리도 BR-T3, BR-T8을 지킨다. 오류 칸 이름은
/// `items[줄].칸`(줄은 0부터)이다.
#[utoipa::path(
    post,
    path = "/api/terms/{term_id}/courses/batch",
    tag = "courses",
    params(("term_id" = i64, Path, description = "학기 id")),
    request_body = CourseBatchRequest,
    responses(
        (status = 201, description = "모두 저장함", body = CourseBatchResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림, 요일 번호가 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "학기가 없음", body = ErrorResponse),
        (status = 409, description = "과목·수준·반이나 강좌 번호가 겹침 (BR-T3, BR-T8, 겹친 줄은 fields)", body = ErrorResponse),
        (status = 422, description = "강좌 수가 1~50개가 아님, 입력 칸이 틀림, 없는 과목·강의실·강사 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn create_courses(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    term_id: Result<Path<i64>, PathRejection>,
    body: Result<Json<CourseBatchRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::EditCourses)?;
    let Path(term_id) = term_id?;
    let Json(request) = body?;
    let courses = parse_batch(&request.items)?;
    let ids = repository::insert_many(&db, term_id, &courses, OffsetDateTime::now_utc()).await?;
    tracing::info!(
        staff_id = staff.id,
        term_id,
        count = ids.len(),
        "강좌 여러 개 저장"
    );
    Ok((StatusCode::CREATED, Json(CourseBatchResponse { ids })))
}

/// `id`인 강좌의 칸과 수업 시간을 모두 본문 값으로 바꾼다. 확인 규칙은 등록과 같다.
#[utoipa::path(
    patch,
    path = "/api/courses/{id}",
    tag = "courses",
    params(("id" = i64, Path, description = "강좌 id")),
    request_body = CourseRequest,
    responses(
        (status = 200, body = CourseResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림, 요일 번호가 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "강좌가 없음", body = ErrorResponse),
        (status = 409, description = "과목·수준·반이 같은 강좌가 있음 (BR-T3)", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림, 없는 과목·강의실·강사 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn update_course(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<CourseRequest>, JsonRejection>,
) -> Result<Json<CourseResponse>, ApiError> {
    staff.require(Action::EditCourses)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let course = parse(&request)?;
    let record = repository::update(&db, id, &course, OffsetDateTime::now_utc())
        .await?
        .ok_or(ApiError::CourseNotFound)?;
    tracing::info!(staff_id = staff.id, course_id = id, "강좌 고침");
    Ok(Json(CourseResponse::from(record)))
}

/// `id`인 강좌와 그 수업 시간을 지운다. 성공하면 204(본문 없음).
#[utoipa::path(
    delete,
    path = "/api/courses/{id}",
    tag = "courses",
    params(("id" = i64, Path, description = "강좌 id")),
    responses(
        (status = 204, description = "지움"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "강좌가 없음", body = ErrorResponse),
        (status = 409, description = "신청 기록이 있는 강좌 (BR-T6)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn delete_course(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
) -> Result<StatusCode, ApiError> {
    staff.require(Action::EditCourses)?;
    let Path(id) = id?;
    let deleted = repository::delete(&db, id)
        .await
        .map_err(|error| ApiError::from_delete(error, ApiError::CourseInUse))?;
    if !deleted {
        return Err(ApiError::CourseNotFound);
    }
    tracing::info!(staff_id = staff.id, course_id = id, "강좌 지움");
    Ok(StatusCode::NO_CONTENT)
}

/// 새 학기를 만들며 다른 학기의 강좌를 골라 가져온다(새 학기 준비, BR-T7). 성공하면 201.
///
/// 학기 칸과 가져올 강좌 칸의 입력 오류는 한 422에 함께 담는다. 가져올 학기가 없으면 404.
#[utoipa::path(
    post,
    path = "/api/term-setups",
    tag = "courses",
    request_body = TermSetupRequest,
    responses(
        (status = 201, description = "새 학기를 만듦", body = TermSetupResponse, headers(("location" = String, description = "새 학기의 주소"))),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "가져올 학기가 없음", body = ErrorResponse),
        (status = 409, description = "같은 이름의 학기가 있음 (BR-T1)", body = ErrorResponse),
        (status = 422, description = "학기 칸이나 가져올 강좌가 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn setup_term(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    body: Result<Json<TermSetupRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::EditCourses)?;
    let Json(request) = body?;
    let source = match request.from_term_id {
        Some(from_term_id) => Some(source_course_ids(&db, from_term_id).await?),
        None => None,
    };
    let term = request
        .term
        .parse()
        .map_err(|errors| ApiError::invalid_input(errors, term_field_name));
    let choice = check_course_choice(&request.course_ids, source.as_deref())
        .map_err(|errors| ApiError::invalid_input(errors, course_choice_field_name));
    let (term, settings) = match (term, choice) {
        (Ok(term), Ok(())) => term,
        (Err(ApiError::InvalidInput(mut fields)), Err(ApiError::InvalidInput(more))) => {
            fields.extend(more);
            return Err(ApiError::InvalidInput(fields));
        }
        (Err(error), _) | (Ok(_), Err(error)) => return Err(error),
    };

    let copy = request.from_term_id.map(|from_term_id| CourseCopy {
        from_term_id,
        course_ids: &request.course_ids,
    });
    let term_id =
        repository::setup_term(&db, &term, settings, copy, OffsetDateTime::now_utc()).await?;
    let course_count = request.course_ids.len();
    tracing::info!(
        staff_id = staff.id,
        term_id,
        from_term_id = ?request.from_term_id,
        course_count,
        "새 학기 준비"
    );

    let location = format!("/api/terms/{term_id}");
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(TermSetupResponse {
            term_id,
            course_count,
        }),
    ))
}

/// 가져올 학기의 강좌 id. 학기가 없으면 404.
async fn source_course_ids(db: &SqlitePool, term_id: i64) -> Result<Vec<i64>, ApiError> {
    terms::get(db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    repository::ids_in_term(db, term_id)
        .await
        .map_err(ApiError::internal)
}

/// 가져올 강좌를 확인한다. `source`는 가져올 학기의 강좌 id이고, 학기를 고르지 않았으면 `None`.
/// 비어 있으면 학기만 만들므로 통과한다.
fn check_course_choice(
    course_ids: &[i64],
    source: Option<&[i64]>,
) -> Result<(), Vec<CourseChoiceError>> {
    if course_ids.is_empty() {
        return Ok(());
    }
    let Some(source) = source else {
        return Err(vec![CourseChoiceError::NoSourceTerm]);
    };
    let mut errors = Vec::new();
    let mut seen = HashSet::new();
    if !course_ids.iter().all(|id| seen.insert(id)) {
        errors.push(CourseChoiceError::Repeated);
    }
    if !course_ids.iter().all(|id| source.contains(id)) {
        errors.push(CourseChoiceError::NotInTerm);
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

/// 본문을 업무 규칙으로 확인한다. 요일 번호가 틀리면 400, 칸이 틀리면 422.
fn parse(request: &CourseRequest) -> Result<NewCourse, ApiError> {
    let input = request.as_input().ok_or(ApiError::MalformedRequest)?;
    NewCourse::parse(input).map_err(|errors| ApiError::invalid_input(errors, field_name))
}

/// 강좌 여러 개를 줄마다 확인한다. 요일 번호가 틀리면 400, 칸이 틀리면 모든 줄의 오류를 모아 422.
fn parse_batch(items: &[CourseRequest]) -> Result<Vec<NewCourse>, ApiError> {
    if items.is_empty() || items.len() > MAX_BATCH {
        return Err(field_error(
            "items",
            format!("강좌는 한 번에 1개부터 {MAX_BATCH}개까지 추가합니다"),
        ));
    }
    let mut courses = Vec::with_capacity(items.len());
    let mut fields = Vec::new();
    for (row, item) in items.iter().enumerate() {
        let input = item.as_input().ok_or(ApiError::MalformedRequest)?;
        match NewCourse::parse(input) {
            Ok(course) => courses.push(course),
            Err(errors) => fields.extend(errors.iter().map(|error| FieldError {
                field: item_field(row, field_name(error)),
                message: error.to_string(),
            })),
        }
    }
    if fields.is_empty() {
        Ok(courses)
    } else {
        Err(ApiError::InvalidInput(fields))
    }
}

impl From<SaveCoursesError> for ApiError {
    fn from(error: SaveCoursesError) -> Self {
        match error {
            SaveCoursesError::TermNotFound => ApiError::TermNotFound,
            SaveCoursesError::MissingReferences(missing) => ApiError::InvalidInput(
                missing
                    .iter()
                    .map(|(row, reference)| FieldError {
                        field: item_field(*row, reference_field_name(reference)),
                        message: reference.to_string(),
                    })
                    .collect(),
            ),
            SaveCoursesError::Conflicts(conflicts) => conflict_error(&conflicts),
            SaveCoursesError::Db(error) => ApiError::internal(error),
        }
    }
}

/// 겹친 줄들을 409로 알린다. BR-T3 겹침이 하나라도 있으면 그것만, 없으면 BR-T8 겹침을 알린다.
fn conflict_error(conflicts: &[RowConflict]) -> ApiError {
    let kind = if conflicts
        .iter()
        .any(|conflict| conflict.kind() == BatchConflictKind::SameCourse)
    {
        BatchConflictKind::SameCourse
    } else {
        BatchConflictKind::SameNumber
    };
    let fields = conflicts
        .iter()
        .filter(|conflict| conflict.kind() == kind)
        .map(|&conflict| FieldError {
            field: conflict_field_name(conflict),
            message: conflict_message(conflict),
        })
        .collect();
    match kind {
        BatchConflictKind::SameCourse => ApiError::DuplicateCourseRows(fields),
        BatchConflictKind::SameNumber => ApiError::DuplicateCourseNumberRows(fields),
    }
}

impl From<SaveCourseError> for ApiError {
    fn from(error: SaveCourseError) -> Self {
        match error {
            SaveCourseError::TermNotFound => ApiError::TermNotFound,
            SaveCourseError::MissingReferences(missing) => {
                ApiError::invalid_input(missing, reference_field_name)
            }
            SaveCourseError::Duplicate => ApiError::DuplicateCourse,
            SaveCourseError::DuplicateNumber => ApiError::DuplicateCourseNumber,
            SaveCourseError::InUse => ApiError::CourseInUseForOpen,
            SaveCourseError::Db(error) => ApiError::internal(error),
        }
    }
}

impl From<TermSetupError> for ApiError {
    fn from(error: TermSetupError) -> Self {
        match error {
            TermSetupError::Term(error) => ApiError::from(error),
            TermSetupError::Course(error) => {
                ApiError::invalid_input(vec![error], course_choice_field_name)
            }
            TermSetupError::Db(error) => ApiError::internal(error),
        }
    }
}
