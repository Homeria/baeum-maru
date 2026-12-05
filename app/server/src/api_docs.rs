//! API 명세(OpenAPI) 묶음 (ADR 0027).
//!
//! 주소마다 `handler.rs`의 요청 처리 함수에 `#[utoipa::path]`, `dto.rs`의 요청·응답 타입에 `ToSchema`를 달고,
//! 그 함수를 아래 `paths(...)`에 더한다. 빠뜨리면 라우터와 견주는 테스트가 실패한다.
//! `cargo test`가 명세를 `app/server/openapi.json`에 쓰고, `just check`는 그 파일이 코드와 같은지 본다.

use utoipa::openapi::security::{ApiKey, ApiKeyValue, HttpAuthScheme, HttpBuilder, SecurityScheme};
use utoipa::{Modify, OpenApi};

use crate::features::{courses, instructors, members, priority_reasons, rooms, subjects, terms};
use crate::http::error::ErrorResponse;
use crate::http::version;

/// 배움마루 서버의 API 명세.
#[derive(OpenApi)]
#[openapi(
    info(
        title = "배움마루 서버 API",
        description = "호스트 PC의 서버가 이 PC와 다른 PC의 화면에 여는 요청 주소. 요청은 HTTP + JSON (ADR 0008).

모든 주소에 공통인 응답은 주소마다 적지 않는다.

- 409 `VERSION_MISMATCH`: `x-baeum-version` 헤더의 앞 두 자리가 호스트와 다름 (ADR 0012). `/api/version`은 빼고.
- 401 `DEVICE_NOT_APPROVED`: 승인하지 않은 기기 (BR-K14). 기기 승인 요청 주소는 빼고.
- 401 `LOGIN_REQUIRED`, `SESSION_LOCKED`: 로그인하지 않았거나 화면이 잠김 (BR-K1, BR-K8). 로그인 없이 받는 주소는 빼고."
    ),
    paths(
        version::get_version,
        members::handler::search_members,
        members::handler::get_member,
        members::handler::create_member,
        members::handler::update_member,
        members::handler::delete_member,
        subjects::handler::list_subjects,
        subjects::handler::get_subject,
        subjects::handler::create_subject,
        subjects::handler::update_subject,
        subjects::handler::delete_subject,
        rooms::handler::list_rooms,
        rooms::handler::get_room,
        rooms::handler::create_room,
        rooms::handler::update_room,
        rooms::handler::delete_room,
        instructors::handler::list_instructors,
        instructors::handler::get_instructor,
        instructors::handler::create_instructor,
        instructors::handler::update_instructor,
        instructors::handler::delete_instructor,
        priority_reasons::handler::list_priority_reasons,
        priority_reasons::handler::create_priority_reason,
        priority_reasons::handler::update_priority_reason,
        priority_reasons::handler::delete_priority_reason,
        terms::handler::list_terms,
        terms::handler::get_term,
        terms::handler::create_term,
        terms::handler::update_term,
        terms::handler::delete_term,
        courses::handler::list_courses,
        courses::handler::get_course,
        courses::handler::create_course,
        courses::handler::update_course,
        courses::handler::delete_course,
        courses::handler::setup_term,
    ),
    components(schemas(ErrorResponse)),
    modifiers(&Security),
    security(("device" = [], "session" = [])),
    tags(
        (name = "version", description = "버전 맞춰 보기 (ADR 0012, BR-H5)"),
        (name = "members", description = "회원 (BR-M2, BR-M4, BR-M5)"),
        (name = "subjects", description = "과목 (BR-J1, BR-J2)"),
        (name = "rooms", description = "강의실 (BR-R1, BR-R2)"),
        (name = "instructors", description = "강사 (BR-I1~I3)"),
        (name = "priority-reasons", description = "우선 배정 사유 (BR-S10)"),
        (name = "terms", description = "학기 (BR-T1, BR-T2, BR-T5)"),
        (name = "courses", description = "강좌 (BR-T3, BR-T4, BR-T6)와 새 학기 준비 (BR-T7)"),
    )
)]
pub(crate) struct ApiDocs;

/// 로그인 증표와 기기 증표를 보내는 방식.
struct Security;

impl Modify for Security {
    fn modify(&self, spec: &mut utoipa::openapi::OpenApi) {
        let components = spec.components.get_or_insert_with(Default::default);
        components.add_security_scheme(
            "session",
            SecurityScheme::Http(
                HttpBuilder::new()
                    .scheme(HttpAuthScheme::Bearer)
                    .description(Some("로그인 증표 (ADR 0014)"))
                    .build(),
            ),
        );
        components.add_security_scheme(
            "device",
            SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
                "x-baeum-device",
                "기기 증표 (BR-K14)",
            ))),
        );
    }
}

#[cfg(test)]
mod tests;
