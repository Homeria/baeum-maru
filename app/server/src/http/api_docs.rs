//! API 명세(OpenAPI) 묶음 (ADR 0027).
//!
//! 요청 처리 함수의 `#[utoipa::path]`와 dto의 `ToSchema`에서 명세를 만든다.
//! 새 주소를 만들면 그 함수를 아래 `paths(...)`에 더한다.
//! `cargo test`가 명세를 `app/server/openapi.json`에 쓰고, `just check`는 그 파일이 코드와 같은지 본다.

use utoipa::OpenApi;

use super::error::ErrorResponse;
use super::version;

/// 배움마루 서버의 API 명세.
#[derive(OpenApi)]
#[openapi(
    info(
        title = "배움마루 서버 API",
        description = "호스트 PC의 서버가 이 PC와 다른 PC의 화면에 여는 요청 주소. 요청은 HTTP + JSON (ADR 0008)."
    ),
    paths(version::get_version),
    components(schemas(ErrorResponse)),
    tags((name = "version", description = "버전 맞춰 보기 (ADR 0012, BR-H5)"))
)]
pub struct ApiDocs;

#[cfg(test)]
mod tests;
