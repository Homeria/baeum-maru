//! 신청: 회원별 목록·신청은 `/api/terms/{termId}/applications`,
//! 강좌별 인원은 `/api/terms/{termId}/application-counts`, 강좌 현황은 `/api/terms/{termId}/course-statuses`,
//! 지우기는 `/api/applications/{id}`,
//! 우선 배정 사유 바꾸기는 `/api/applications/{id}/priority-reasons`,
//! 신규 접수(새 회원과 신청을 함께)는 `/api/terms/{termId}/intakes`.

use axum::Json;
use axum::Router;
use axum::extract::FromRef;
use axum::extract::rejection::{JsonRejection, PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::{StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::{delete, get, post, put};
use baeum_domain::{Action, NewMember, Reason};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::dto::{
    ApplicationCountListResponse, ApplicationCountResponse, ApplicationListResponse,
    ApplicationResponse, CoursePrioritiesRequest, CourseStatusListResponse, CourseStatusResponse,
    DeleteApplicationRequest, IntakeRequest, IntakeResponse, ListApplicationsParams,
    SetPriorityReasonsRequest, SetPriorityReasonsResponse, SubmitApplicationsRequest,
    SubmitApplicationsResponse, SubmittedResponse,
};
use super::error::{DeleteApplicationError, IntakeError, SetPrioritiesError, SubmitError};
use super::repository;
use super::service::priorities as application_priorities;
use super::service::statuses;
use super::service::{self, CoursePriorities, IntakeApplications, NewApplications};
use crate::features::auth::middleware::CurrentStaff;
use crate::features::members::dto::field_name as member_field_name;
use crate::features::terms::repository as terms;
use crate::http::changes::{ChangeKind, ChangeNotices, notifies};
use crate::http::error::{ApiError, ErrorResponse, RuleViolationResponse, field_error};
use crate::infra::clock::local_date;

/// 신청 요청 주소. 로그인한 요청만 받는 묶음에 들어간다 (ADR 0023).
pub(crate) fn routes<S>(notices: &ChangeNotices) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    SqlitePool: FromRef<S>,
{
    Router::new()
        .route(
            "/api/terms/{term_id}/applications",
            notifies(
                get(list_applications).post(submit_applications),
                notices,
                ChangeKind::Application,
            ),
        )
        .route(
            "/api/terms/{term_id}/intakes",
            // 회원과 신청을 함께 저장하므로 두 알림을 다 보낸다
            notifies(
                notifies(post(take_intake), notices, ChangeKind::Member),
                notices,
                ChangeKind::Application,
            ),
        )
        .route(
            "/api/terms/{term_id}/application-counts",
            get(list_application_counts),
        )
        .route(
            "/api/terms/{term_id}/course-statuses",
            get(list_course_statuses),
        )
        .route(
            "/api/applications/{id}",
            notifies(delete(delete_application), notices, ChangeKind::Application),
        )
        .route(
            "/api/applications/{id}/priority-reasons",
            notifies(put(set_priority_reasons), notices, ChangeKind::Application),
        )
}

/// 이 학기의 모든 강좌의 신청 인원, 선발 단계, 마감한 강좌의 결과 인원. 학기가 없으면 404.
#[utoipa::path(
    get,
    path = "/api/terms/{term_id}/course-statuses",
    tag = "applications",
    params(("term_id" = i64, Path, description = "학기 id")),
    responses(
        (status = 200, body = CourseStatusListResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "학기가 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_course_statuses(
    State(db): State<SqlitePool>,
    term_id: Result<Path<i64>, PathRejection>,
) -> Result<Json<CourseStatusListResponse>, ApiError> {
    let Path(term_id) = term_id?;
    terms::get(&db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    let courses = statuses::course_statuses(&db, term_id)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(CourseStatusListResponse {
        items: courses
            .into_iter()
            .map(CourseStatusResponse::from)
            .collect(),
    }))
}

/// 회원이 이 학기에 낸 유효한 신청. 학기가 없으면 404.
#[utoipa::path(
    get,
    path = "/api/terms/{term_id}/applications",
    tag = "applications",
    params(("term_id" = i64, Path, description = "학기 id"), ListApplicationsParams),
    responses(
        (status = 200, body = ApplicationListResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "학기가 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_applications(
    State(db): State<SqlitePool>,
    term_id: Result<Path<i64>, PathRejection>,
    params: Result<Query<ListApplicationsParams>, QueryRejection>,
) -> Result<Json<ApplicationListResponse>, ApiError> {
    let Path(term_id) = term_id?;
    let Query(params) = params?;
    terms::get(&db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    let records = repository::list_for_member(&db, term_id, params.member_id)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(ApplicationListResponse {
        items: records.into_iter().map(ApplicationResponse::from).collect(),
    }))
}

/// 이 학기 강좌별 유효한 신청 인원. 학기가 없으면 404.
#[utoipa::path(
    get,
    path = "/api/terms/{term_id}/application-counts",
    tag = "applications",
    params(("term_id" = i64, Path, description = "학기 id")),
    responses(
        (status = 200, body = ApplicationCountListResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 404, description = "학기가 없음", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn list_application_counts(
    State(db): State<SqlitePool>,
    term_id: Result<Path<i64>, PathRejection>,
) -> Result<Json<ApplicationCountListResponse>, ApiError> {
    let Path(term_id) = term_id?;
    terms::get(&db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    let counts = repository::count_by_course(&db, term_id)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(ApplicationCountListResponse {
        items: counts
            .into_iter()
            .map(ApplicationCountResponse::from)
            .collect(),
    }))
}

/// 회원 한 명의 신청 여러 건을 한 번에 저장한다(접수). 성공하면 201과 새 id들.
///
/// 규칙을 어기면 409 `RULES_BROKEN`과 어긴 규칙들(BR-A5). 사유를 적으면 받는다(BR-A6).
#[utoipa::path(
    post,
    path = "/api/terms/{term_id}/applications",
    tag = "applications",
    params(("term_id" = i64, Path, description = "학기 id")),
    request_body = SubmitApplicationsRequest,
    responses(
        (status = 201, description = "저장함", body = SubmitApplicationsResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음 (규칙 예외 사유, 우선 배정 사유를 적을 때는 그 권한도)", body = ErrorResponse),
        (status = 404, description = "학기, 회원, 강좌가 없음", body = ErrorResponse),
        (status = 409, description = "추첨한 강좌, 끝난 학기, 신청 규칙 위반 (RULES_BROKEN과 violations, BR-A5)", body = ErrorResponse),
        (status = 422, description = "입력 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn submit_applications(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    term_id: Result<Path<i64>, PathRejection>,
    body: Result<Json<SubmitApplicationsRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::TakeApplications)?;
    let Path(term_id) = term_id?;
    let Json(request) = body?;
    let reason = check_choices(
        staff,
        &request.course_ids,
        request.override_reason.as_deref(),
        &request.priorities,
    )?;
    terms::get(&db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    let priorities = course_priorities(&request.priorities);

    let new = NewApplications {
        term_id,
        member_id: request.member_id,
        course_ids: &request.course_ids,
        override_reason: reason.as_ref().map(Reason::as_str),
        staff_id: staff.id,
        priorities: &priorities,
    };
    let submitted = service::submit(&db, new, OffsetDateTime::now_utc()).await?;
    tracing::info!(
        staff_id = staff.id,
        term_id,
        member_id = request.member_id,
        count = submitted.len(),
        additional = submitted
            .iter()
            .filter(|item| item.additional.is_some())
            .count(),
        overridden = reason.is_some(),
        "신청 저장"
    );
    Ok((
        StatusCode::CREATED,
        Json(SubmitApplicationsResponse {
            items: submitted.into_iter().map(SubmittedResponse::from).collect(),
        }),
    ))
}

/// 새 회원과 그 회원의 신청을 한 번에 저장한다(신규 접수). 성공하면 201과 새 회원 id, 새 신청 id들.
///
/// 회원 칸과 신청 칸의 입력 오류는 한 422에 함께 담는다. 그 밖의 오류는 회원 등록, 신청과 같고,
/// 하나라도 막히면 회원도 신청도 저장하지 않는다.
#[utoipa::path(
    post,
    path = "/api/terms/{term_id}/intakes",
    tag = "applications",
    params(("term_id" = i64, Path, description = "학기 id")),
    request_body = IntakeRequest,
    responses(
        (status = 201, description = "회원과 신청을 저장함", body = IntakeResponse, headers(("location" = String, description = "새 회원의 주소"))),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "학기나 강좌가 없음", body = ErrorResponse),
        (status = 409, description = "회원번호가 겹침, 추첨한 강좌, 끝난 학기, 신청 규칙 위반 (RULES_BROKEN)", body = ErrorResponse),
        (status = 422, description = "회원 칸이나 신청 칸이 틀림 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn take_intake(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    term_id: Result<Path<i64>, PathRejection>,
    body: Result<Json<IntakeRequest>, JsonRejection>,
) -> Result<impl IntoResponse, ApiError> {
    staff.require(Action::EditMembers)?;
    staff.require(Action::TakeApplications)?;
    let Path(term_id) = term_id?;
    let Json(request) = body?;
    let now = OffsetDateTime::now_utc();
    // 생년월일은 이 PC의 날짜로 비교 (회원 등록과 같다)
    let member = NewMember::parse(request.member.as_input(), local_date(now))
        .map_err(|errors| ApiError::invalid_input(errors, member_field_name));
    let choices = check_choices(
        staff,
        &request.course_ids,
        request.override_reason.as_deref(),
        &request.priorities,
    );
    let (member, reason) = match (member, choices) {
        (Ok(member), Ok(reason)) => (member, reason),
        (Err(ApiError::InvalidInput(mut fields)), Err(ApiError::InvalidInput(more))) => {
            fields.extend(more);
            return Err(ApiError::InvalidInput(fields));
        }
        // 신청 칸의 권한 오류는 회원 칸 입력 오류보다 먼저 알린다
        (_, Err(error)) | (Err(error), Ok(_)) => return Err(error),
    };
    terms::get(&db, term_id)
        .await
        .map_err(ApiError::internal)?
        .ok_or(ApiError::TermNotFound)?;
    let priorities = course_priorities(&request.priorities);

    let applications = IntakeApplications {
        term_id,
        course_ids: &request.course_ids,
        override_reason: reason.as_ref().map(Reason::as_str),
        staff_id: staff.id,
        priorities: &priorities,
    };
    let intake = service::intake(&db, &member, applications, now).await?;
    tracing::info!(
        staff_id = staff.id,
        term_id,
        member_id = intake.member_id,
        count = intake.submitted.len(),
        additional = intake
            .submitted
            .iter()
            .filter(|item| item.additional.is_some())
            .count(),
        overridden = reason.is_some(),
        "신규 접수 저장"
    );
    let location = format!("/api/members/{}", intake.member_id);
    Ok((
        StatusCode::CREATED,
        [(header::LOCATION, location)],
        Json(IntakeResponse {
            member_id: intake.member_id,
            items: intake
                .submitted
                .into_iter()
                .map(SubmittedResponse::from)
                .collect(),
        }),
    ))
}

/// 접수됨 신청을 지우고 삭제 기록을 남긴다(BR-D1~D3). 성공하면 204(본문 없음).
///
/// 본문의 사유는 선택이다. 선발 뒤의 신청이면 409.
#[utoipa::path(
    delete,
    path = "/api/applications/{id}",
    tag = "applications",
    params(("id" = i64, Path, description = "신청 id")),
    request_body = DeleteApplicationRequest,
    responses(
        (status = 204, description = "지우고 삭제 기록을 남김"),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "신청이 없음", body = ErrorResponse),
        (status = 409, description = "접수됨이 아닌 신청 (BR-D1)", body = ErrorResponse),
        (status = 422, description = "사유가 너무 김 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn delete_application(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<DeleteApplicationRequest>, JsonRejection>,
) -> Result<StatusCode, ApiError> {
    staff.require(Action::TakeApplications)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let reason = parse_reason(request.reason.as_deref(), "reason")?;
    service::delete(
        &db,
        id,
        staff.id,
        reason.as_ref().map(Reason::as_str),
        OffsetDateTime::now_utc(),
    )
    .await
    .map_err(|error| match error {
        DeleteApplicationError::NotFound => ApiError::ApplicationNotFound,
        DeleteApplicationError::NotSubmitted => ApiError::ApplicationNotDeletable,
        DeleteApplicationError::Db(error) => ApiError::internal(error),
    })?;
    tracing::info!(staff_id = staff.id, application_id = id, "신청 지움");
    Ok(StatusCode::NO_CONTENT)
}

/// 신청의 우선 배정 사유를 본문 목록으로 바꾼다(BR-S12, BR-S13). 바뀐 것은 기록한다(BR-S14).
///
/// 추첨한 강좌면 그 추첨이 취소되고 응답의 `lotteryCancelled`가 `true`다. 마감한 강좌면 409.
#[utoipa::path(
    put,
    path = "/api/applications/{id}/priority-reasons",
    tag = "applications",
    params(("id" = i64, Path, description = "신청 id")),
    request_body = SetPriorityReasonsRequest,
    responses(
        (status = 200, body = SetPriorityReasonsResponse),
        (status = 400, description = "본문이나 주소의 모양이 틀림", body = ErrorResponse),
        (status = 403, description = "권한 없음", body = ErrorResponse),
        (status = 404, description = "신청이 없음", body = ErrorResponse),
        (status = 409, description = "바꿀 수 없는 신청이거나 선발을 마감한 강좌", body = ErrorResponse),
        (status = 422, description = "없는 사유 (fields)", body = ErrorResponse),
        (status = 500, description = "서버 오류", body = ErrorResponse),
    ),
)]
async fn set_priority_reasons(
    State(db): State<SqlitePool>,
    staff: CurrentStaff,
    id: Result<Path<i64>, PathRejection>,
    body: Result<Json<SetPriorityReasonsRequest>, JsonRejection>,
) -> Result<Json<SetPriorityReasonsResponse>, ApiError> {
    staff.require(Action::AssignPriority)?;
    let Path(id) = id?;
    let Json(request) = body?;
    let result = application_priorities::set(
        &db,
        id,
        &request.reason_ids,
        staff.id,
        OffsetDateTime::now_utc(),
    )
    .await
    .map_err(|error| match error {
        SetPrioritiesError::NotFound => ApiError::ApplicationNotFound,
        SetPrioritiesError::NotChangeable => ApiError::ApplicationNotChangeable,
        SetPrioritiesError::Closed => ApiError::SelectionClosed,
        error @ SetPrioritiesError::ReasonNotFound(_) => {
            field_error("reasonIds", error.to_string())
        }
        SetPrioritiesError::Db(error) => ApiError::internal(error),
    })?;
    // BR-S15: 사유는 민감할 수 있어 로그에 남기지 않는다. 기록은 DB에 있다
    tracing::info!(
        staff_id = staff.id,
        application_id = id,
        changed = result.changed,
        lottery_cancelled = result.lottery_cancelled,
        "우선 배정 바꿈"
    );
    Ok(Json(SetPriorityReasonsResponse {
        lottery_cancelled: result.lottery_cancelled,
    }))
}

/// 신청 칸(고른 강좌, 규칙 예외 사유, 우선 배정 사유)을 확인하고 칸마다 필요한 권한을 본다.
/// 확인한 규칙 예외 사유를 돌려준다.
fn check_choices(
    staff: CurrentStaff,
    course_ids: &[i64],
    override_reason: Option<&str>,
    priorities: &[CoursePrioritiesRequest],
) -> Result<Option<Reason>, ApiError> {
    if course_ids.is_empty() {
        return Err(field_error(
            "courseIds",
            "강좌를 하나 이상 골라 주세요".to_owned(),
        ));
    }
    let reason = parse_reason(override_reason, "overrideReason")?;
    if reason.is_some() {
        staff.require(Action::OverrideRules)?;
    }
    if priorities.iter().any(|p| !p.reason_ids.is_empty()) {
        staff.require(Action::AssignPriority)?;
    }
    Ok(reason)
}

/// 요청의 우선 배정 사유를 service가 받는 모양으로 바꾼다.
fn course_priorities(priorities: &[CoursePrioritiesRequest]) -> Vec<CoursePriorities<'_>> {
    priorities
        .iter()
        .map(|p| CoursePriorities {
            course_id: p.course_id,
            reason_ids: &p.reason_ids,
        })
        .collect()
}

/// 사유 칸을 확인한다. 비었으면 `None`, 너무 길면 `field` 칸의 422.
fn parse_reason(input: Option<&str>, field: &'static str) -> Result<Option<Reason>, ApiError> {
    Reason::parse(input.unwrap_or("")).map_err(|error| field_error(field, error.to_string()))
}

impl From<IntakeError> for ApiError {
    fn from(error: IntakeError) -> Self {
        match error {
            IntakeError::Member(error) => error.into(),
            IntakeError::Applications(error) => error.into(),
            IntakeError::Db(error) => ApiError::internal(error),
        }
    }
}

impl From<SubmitError> for ApiError {
    fn from(error: SubmitError) -> Self {
        match error {
            SubmitError::MemberNotFound => ApiError::MemberNotFound,
            SubmitError::CourseNotFound(_) => ApiError::CourseNotFound,
            SubmitError::CourseDrawn(_) => ApiError::CourseDrawn,
            SubmitError::TermEnded(_) => ApiError::TermEnded,
            // 화면은 목록에서 고른 사유만, 추가 신청이 아닌 강좌에만 보낸다. 그 사이 사유가
            // 지워졌거나 강좌가 마감됐을 때만 온다
            error @ (SubmitError::PriorityForUnchosenCourse(_)
            | SubmitError::PriorityReasonNotFound(_)
            | SubmitError::PriorityForAdditional(_)) => {
                field_error("priorities", error.to_string())
            }
            SubmitError::RulesBroken(violations) => ApiError::RulesBroken(
                violations
                    .into_iter()
                    .map(RuleViolationResponse::from)
                    .collect(),
            ),
            SubmitError::Db(error) => ApiError::internal(error),
        }
    }
}
