//! 이 PC와 다른 PC의 화면이 붙는 HTTP 서버의 요청 주소 묶기. 서버 띄우기는 [`crate::serve`].
//!
//! ADR 0008: 요청은 HTTP + JSON, 변경 알림은 SSE.

use axum::extract::FromRef;
use axum::http::{HeaderName, HeaderValue, Method, header};
use axum::routing::get;
use axum::{Router, middleware};
use sqlx::SqlitePool;
use tower_http::cors::CorsLayer;
use tower_http::set_header::SetResponseHeaderLayer;

use crate::features::backups::service::Backups;
use crate::features::{
    access_logs, applications, auth, backups, courses, devices, handover, instructors, lotteries,
    members, organization, priority_reasons, rooms, rosters, selection_results, setup,
    shared_memos, staff, subjects, terms,
};
use crate::http::changes::ChangeNotices;
use crate::http::version;
use crate::infra::version::Version;

/// 응답을 읽어도 되는 Tauri 창의 주소.
const APP_ORIGINS: [&str; 2] = [
    // Windows
    "http://tauri.localhost",
    // macOS, Linux
    "tauri://localhost",
];

/// 개발 모드(`just dev`)의 창 주소. 이 PC의 서버로는 Vite가 넘겨줘서 필요 없고, 다른 PC의
/// 호스트에 접속해 볼 때만 쓰인다. 출시 빌드에는 들어가지 않는다.
const DEV_ORIGIN: Option<&str> = if cfg!(debug_assertions) {
    Some("http://localhost:5173")
} else {
    None
};

/// 요청 처리 함수들이 함께 쓰는 것.
#[derive(Debug, Clone)]
pub struct AppState {
    /// 이 PC(호스트)의 버전.
    host: Version,
    db: SqlitePool,
    backups: Backups,
    changes: ChangeNotices,
}

impl AppState {
    pub fn new(host: Version, db: SqlitePool, backups: Backups) -> Self {
        AppState {
            host,
            db,
            backups,
            changes: ChangeNotices::new(),
        }
    }
}

impl AppState {
    /// 변경 알림을 보내는 곳. 요청이 아닌 곳(공용 메모 지우기)에서도 알릴 때 쓴다.
    pub(crate) fn changes(&self) -> ChangeNotices {
        self.changes.clone()
    }
}

impl FromRef<AppState> for ChangeNotices {
    fn from_ref(state: &AppState) -> Self {
        // 같은 방송 채널을 함께 가리키는 손잡이만 복사됨
        state.changes.clone()
    }
}

impl FromRef<AppState> for Backups {
    fn from_ref(state: &AppState) -> Self {
        state.backups.clone()
    }
}

// 처리 함수가 State<Version>, State<SqlitePool>로 필요한 것만 꺼내게 함
impl FromRef<AppState> for Version {
    fn from_ref(state: &AppState) -> Self {
        state.host
    }
}

impl FromRef<AppState> for SqlitePool {
    fn from_ref(state: &AppState) -> Self {
        // 연결 묶음을 함께 가리키는 손잡이만 복사됨
        state.db.clone()
    }
}

/// 모든 요청 주소를 묶은 라우터.
pub fn router(state: AppState) -> Router {
    let notices = state.changes.clone();
    // BR-K1: 로그인한 요청만 받는다. 데이터를 바꾸는 주소에는 변경 알림을 붙인다 (ADR 0008)
    let signed_in = Router::new()
        .merge(auth::handler::routes())
        .merge(organization::handler::routes(&notices))
        .merge(members::handler::routes(&notices))
        .merge(rooms::handler::routes(&notices))
        .merge(priority_reasons::handler::routes(&notices))
        .merge(subjects::handler::routes(&notices))
        .merge(instructors::handler::routes(&notices))
        .merge(shared_memos::handler::routes(&notices))
        .merge(terms::handler::routes(&notices))
        .merge(courses::handler::routes(&notices))
        .merge(applications::handler::routes(&notices))
        .merge(lotteries::handler::routes(&notices))
        .merge(rosters::handler::routes(&notices))
        .merge(selection_results::handler::routes(&notices))
        .merge(staff::handler::routes(&notices))
        .merge(access_logs::handler::routes(&notices))
        .merge(backups::handler::routes(&notices))
        .merge(handover::handler::routes())
        .merge(devices::handler::routes(&notices))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            auth::middleware::require_session,
        ));

    // BR-K14: 승인한 기기만 받는다. 기기 확인은 로그인 확인보다 먼저 한다
    // (route_layer는 나중에 붙인 것이 바깥)
    let approved = Router::new()
        // 처음 설정은 직원이 없을 때 하므로 로그인 없이 받는다
        .merge(setup::handler::routes())
        // 로그인, 잠금 풀기, 로그아웃, 복구는 로그인 확인을 거치지 않는다
        .merge(auth::handler::login_routes())
        // BR-K17: 로그인 전 화면에서 실행 모드를 바꿀 때 관리자 PIN을 확인한다
        .merge(handover::handler::permit_routes())
        .merge(signed_in)
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            auth::middleware::require_device,
        ));

    // 버전 확인은 기기 확인보다 먼저 한다
    let checked = Router::new()
        // BR-K15: 승인받지 않은 기기가 요청하고 결과를 본다
        .merge(devices::handler::approval_routes())
        .merge(approved)
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            version::require_compatible,
        ));

    let app = Router::new()
        .route("/api/version", get(version::get_version))
        .merge(checked)
        .with_state(state);
    with_api_docs(app).layer(no_store()).layer(cors())
}

/// ADR 0027: 개발 빌드(`api-docs` 기능)에서만 `/docs`에 Swagger UI를 붙인다.
/// 로그인·기기 확인 바깥이라 명세를 누구나 본다. 배포 빌드에는 들어가지 않는다.
#[cfg(feature = "api-docs")]
fn with_api_docs(app: Router) -> Router {
    use utoipa::OpenApi;
    use utoipa_swagger_ui::SwaggerUi;

    app.merge(
        SwaggerUi::new("/docs").url("/docs/openapi.json", crate::api_docs::ApiDocs::openapi()),
    )
}

#[cfg(not(feature = "api-docs"))]
fn with_api_docs(app: Router) -> Router {
    app
}

/// 응답에 회원 정보가 담기므로 창(WebView)이 디스크에 캐시하지 않게 한다.
fn no_store() -> SetResponseHeaderLayer<HeaderValue> {
    SetResponseHeaderLayer::overriding(header::CACHE_CONTROL, HeaderValue::from_static("no-store"))
}

/// 창의 화면은 주소가 달라서(CORS) 서버가 허락해야 응답을 읽는다.
fn cors() -> CorsLayer {
    CorsLayer::new()
        .allow_origin(
            APP_ORIGINS
                .into_iter()
                .chain(DEV_ORIGIN)
                .map(HeaderValue::from_static)
                .collect::<Vec<_>>(),
        )
        .allow_methods([
            Method::GET,
            Method::POST,
            // 우선 사유 지정, 두 번째 위치 설정
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
        ])
        .allow_headers([
            header::CONTENT_TYPE,
            // 세션 증표 (ADR 0014)
            header::AUTHORIZATION,
            HeaderName::from_static(version::VERSION_HEADER),
            // 기기 증표 (BR-K14)
            HeaderName::from_static(auth::middleware::DEVICE_HEADER),
            // 화면이 스스로 한 요청 (BR-K8)
            HeaderName::from_static(auth::middleware::QUIET_HEADER),
        ])
}

#[cfg(test)]
mod tests;
