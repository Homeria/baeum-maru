use std::net::{Ipv4Addr, SocketAddr};

use axum::body::Body;
use axum::extract::connect_info::MockConnectInfo;
use axum::http::{Request, Response, StatusCode};
use tower::ServiceExt;

use super::*;

async fn send(request: Request<Body>) -> Response<Body> {
    let dir = tempfile::tempdir().unwrap();
    let db = crate::infra::db::open(dir.path()).await.unwrap();
    let backups = Backups::new(db.clone(), dir.path());
    // 호스트 PC 자신의 창에서 보낸 것으로 본다
    router(AppState::new("0.1.0".parse().unwrap(), db, backups))
        .layer(MockConnectInfo(SocketAddr::from((
            Ipv4Addr::LOCALHOST,
            50000,
        ))))
        .oneshot(request)
        .await
        .unwrap()
}

async fn allowed_origin(origin: &str) -> Option<HeaderValue> {
    let request = Request::get("/api/version")
        .header(header::ORIGIN, origin)
        .body(Body::empty())
        .unwrap();
    let response = send(request).await;
    response
        .headers()
        .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
        .cloned()
}

#[tokio::test]
async fn cors_allows_app_window() {
    for origin in APP_ORIGINS {
        assert_eq!(allowed_origin(origin).await.unwrap(), origin);
    }
}

#[tokio::test]
async fn cors_rejects_other_pages() {
    assert_eq!(allowed_origin("http://example.com").await, None);
}

#[tokio::test]
async fn cors_allows_json_writes_from_app_window() {
    // 화면이 쓰는 쓰기 메서드 전부 (ui/src/api/client.ts의 Method)
    for method in ["POST", "PUT", "PATCH", "DELETE"] {
        let request = Request::options("/api/members/1")
            .header(header::ORIGIN, APP_ORIGINS[0])
            .header(header::ACCESS_CONTROL_REQUEST_METHOD, method)
            .header(
                header::ACCESS_CONTROL_REQUEST_HEADERS,
                "content-type, authorization",
            )
            .body(Body::empty())
            .unwrap();

        let response = send(request).await;

        let headers = response.headers();
        let methods = headers[header::ACCESS_CONTROL_ALLOW_METHODS]
            .to_str()
            .unwrap();
        assert!(methods.contains(method), "{methods}");
        let allowed = headers[header::ACCESS_CONTROL_ALLOW_HEADERS]
            .to_str()
            .unwrap();
        assert!(allowed.contains("content-type"), "{allowed}");
        assert!(allowed.contains("authorization"), "{allowed}");
    }
}

async fn post_member(version: Option<&str>) -> Response<Body> {
    let mut request =
        Request::post("/api/members").header(header::CONTENT_TYPE, "application/json");
    if let Some(version) = version {
        request = request.header(version::VERSION_HEADER, version);
    }
    let body = r#"{"memberNo":"00001","name":"회원1","phoneNumber":"01000000001"}"#;
    send(request.body(Body::from(body)).unwrap()).await
}

#[tokio::test]
async fn rejects_request_without_version() {
    let response = post_member(None).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
}

#[tokio::test]
async fn rejects_request_from_other_minor_version() {
    let response = post_member(Some("0.2.0")).await;

    assert_eq!(response.status(), StatusCode::CONFLICT);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let body: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(body["code"], "VERSION_MISMATCH");
}

#[tokio::test]
async fn accepts_request_when_only_patch_differs() {
    let response = post_member(Some("0.1.9")).await;

    // 버전 확인을 지나 로그인 확인에서 멈춘다 (로그인하지 않은 요청)
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let body: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(body["code"], "LOGIN_REQUIRED");
}

#[tokio::test]
async fn responses_are_not_cached() {
    let request = Request::get("/api/version").body(Body::empty()).unwrap();

    let response = send(request).await;

    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
}

async fn status_of(uri: &str) -> StatusCode {
    let request = Request::get(uri).body(Body::empty()).unwrap();
    send(request).await.status()
}

/// ADR 0027: 개발 빌드는 /docs에 Swagger UI와 명세를 낸다.
#[cfg(feature = "api-docs")]
#[tokio::test]
async fn dev_build_serves_api_docs() {
    assert_eq!(status_of("/docs/").await, StatusCode::OK);
    assert_eq!(status_of("/docs/openapi.json").await, StatusCode::OK);
}

/// ADR 0027: 배포 빌드에는 /docs가 없다.
#[cfg(not(feature = "api-docs"))]
#[tokio::test]
async fn release_build_has_no_api_docs() {
    assert_eq!(status_of("/docs/").await, StatusCode::NOT_FOUND);
    assert_eq!(status_of("/docs/openapi.json").await, StatusCode::NOT_FOUND);
}
