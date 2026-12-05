use std::collections::BTreeSet;
use std::net::{Ipv4Addr, SocketAddr};
use std::path::Path;

use axum::body::Body;
use axum::extract::connect_info::MockConnectInfo;
use axum::http::{Request, StatusCode};
use tower::ServiceExt;

use super::*;
use crate::features::backups::service::Backups;
use crate::router::{AppState, router};

/// 명세를 `app/server/openapi.json`에 쓴다. `just check`가 커밋한 파일과 견준다.
#[test]
fn export_openapi() {
    let json = ApiDocs::openapi()
        .to_pretty_json()
        .expect("명세를 JSON으로 바꾸지 못함");
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/openapi.json");
    std::fs::write(path, json + "\n").expect("openapi.json을 쓰지 못함");
}

/// 코드가 등록한 주소·방식과 명세가 똑같다. 새 주소를 명세에 빠뜨리면 실패한다.
///
/// 방식은 확인 층이 405보다 먼저 답해서 라우터로 가릴 수 없다. 그래서 등록 코드
/// `.route("/api/…", get(…).post(…))`에서 읽고, 라우터에는 그 주소가 붙어 있는지만 본다.
#[tokio::test]
async fn spec_lists_every_route() {
    let mut registered = BTreeSet::new();
    registered_routes(
        Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/src")),
        &mut registered,
    );
    assert!(!registered.is_empty(), "등록한 주소를 찾지 못함");

    let documented = documented_routes();
    let missing: Vec<_> = registered.difference(&documented).collect();
    let extra: Vec<_> = documented.difference(&registered).collect();
    assert!(missing.is_empty(), "명세에 없는 주소: {missing:?}");
    assert!(extra.is_empty(), "코드에 없는 주소: {extra:?}");

    // 등록 코드가 라우터에 실제로 붙었는지. 붙지 않은 주소는 404
    let dir = tempfile::tempdir().unwrap();
    let db = crate::infra::db::open(dir.path()).await.unwrap();
    let app = router(AppState::new(
        "0.1.0".parse().unwrap(),
        db.clone(),
        Backups::new(db, dir.path()),
    ))
    .layer(MockConnectInfo(SocketAddr::from((
        Ipv4Addr::LOCALHOST,
        50000,
    ))));
    for (method, path) in &registered {
        let request = Request::builder()
            .method(method.as_str())
            .uri(sample_uri(path))
            .body(Body::empty())
            .unwrap();
        let status = app.clone().oneshot(request).await.unwrap().status();
        assert_ne!(
            status,
            StatusCode::NOT_FOUND,
            "라우터에 없음: {method} {path}"
        );
    }
}

/// 명세에 적은 (방식, 주소).
fn documented_routes() -> BTreeSet<(String, String)> {
    let spec = ApiDocs::openapi();
    let mut routes = BTreeSet::new();
    for (path, item) in &spec.paths.paths {
        for (method, operation) in [
            ("GET", &item.get),
            ("POST", &item.post),
            ("PUT", &item.put),
            ("PATCH", &item.patch),
            ("DELETE", &item.delete),
        ] {
            if operation.is_some() {
                routes.insert((method.to_owned(), path.clone()));
            }
        }
    }
    routes
}

/// 코드에서 `.route("/api/…", …)`로 등록한 (방식, 주소)를 모두 모은다. 테스트 파일은 뺀다.
fn registered_routes(dir: &Path, routes: &mut BTreeSet<(String, String)>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.file_stem().is_some_and(|stem| stem == "tests") {
            continue;
        }
        if path.is_dir() {
            registered_routes(&path, routes);
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            let source = std::fs::read_to_string(&path).unwrap();
            for (start, _) in source.match_indices(".route(") {
                let call = call_arguments(&source[start + ".route(".len()..]);
                let Some(literal) = call.trim_start().strip_prefix('"') else {
                    continue;
                };
                let Some(end) = literal.find('"') else {
                    continue;
                };
                let route = &literal[..end];
                if !route.starts_with("/api") {
                    continue;
                }
                for method in ["get", "post", "put", "patch", "delete"] {
                    if has_call(&literal[end..], method) {
                        routes.insert((method.to_uppercase(), route.to_owned()));
                    }
                }
            }
        }
    }
}

/// 여는 괄호 바로 뒤부터 짝이 맞는 닫는 괄호 앞까지.
fn call_arguments(rest: &str) -> &str {
    let mut depth = 1;
    for (i, c) in rest.char_indices() {
        match c {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return &rest[..i];
                }
            }
            _ => {}
        }
    }
    rest
}

/// `name(`이 다른 이름의 일부(`forget(`)가 아닌 채로 있는지.
fn has_call(code: &str, name: &str) -> bool {
    let pattern = format!("{name}(");
    code.match_indices(&pattern).any(|(i, _)| {
        !code[..i]
            .chars()
            .next_back()
            .is_some_and(|c| c.is_alphanumeric() || c == '_')
    })
}

/// `{id}` 같은 자리에 숫자를 넣은 요청 주소.
fn sample_uri(path: &str) -> String {
    let mut uri = String::new();
    let mut rest = path;
    while let Some(start) = rest.find('{') {
        uri.push_str(&rest[..start]);
        uri.push('1');
        rest = &rest[rest[start..].find('}').unwrap() + start + 1..];
    }
    uri.push_str(rest);
    uri
}
