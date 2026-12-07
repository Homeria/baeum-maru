use std::convert::Infallible;
use std::sync::mpsc;

use hyper::body::Incoming;
use hyper::server::conn::http1 as server;
use hyper::service::service_fn;
use hyper::{Response, StatusCode};
use tokio::io::DuplexStream;

use super::*;

const HOST_NONCE: [u8; 32] = [7; 32];

/// 가짜 호스트가 받은 요청.
struct Received {
    path: String,
    version: Option<String>,
    token: Option<String>,
    body: Value,
}

fn started() -> (StatusCode, String) {
    let host_nonce = ApprovalNonce::from_random(HOST_NONCE).to_string();
    let body =
        json!({ "token": "ab".repeat(32), "hostNonce": host_nonce, "remainingSeconds": 300 });
    (StatusCode::CREATED, body.to_string())
}

fn revealed() -> (StatusCode, String) {
    (StatusCode::NO_CONTENT, String::new())
}

/// `start`와 `reveal`에 정해 둔 답을 하는 가짜 호스트. 받은 요청은 채널로 알려 준다.
fn host(
    start: (StatusCode, String),
    reveal: (StatusCode, String),
) -> (DuplexStream, mpsc::Receiver<Received>) {
    let (client, stream) = tokio::io::duplex(1024);
    let (seen, received) = mpsc::channel();
    let answer = service_fn(move |request: Request<Incoming>| {
        let seen = seen.clone();
        let (status, text) = if request.uri().path() == "/api/approval/start" {
            start.clone()
        } else {
            reveal.clone()
        };
        async move {
            let header = |name: &str| {
                let value = request.headers().get(name)?;
                Some(value.to_str().unwrap().to_owned())
            };
            let (path, version, token) = (
                request.uri().path().to_owned(),
                header(VERSION_HEADER),
                header(DEVICE_HEADER),
            );
            let body = request.into_body().collect().await.unwrap().to_bytes();
            seen.send(Received {
                path,
                version,
                token,
                body: serde_json::from_slice(&body).unwrap(),
            })
            .unwrap();
            let response = Response::builder()
                .status(status)
                .body(Full::new(Bytes::from(text)))
                .unwrap();
            Ok::<_, Infallible>(response)
        }
    });
    tokio::spawn(async move {
        // 시험이 먼저 끝나면 연결이 끊겨 오류가 난다
        let _ = server::Builder::new()
            .serve_connection(TokioIo::new(stream), answer)
            .await;
    });
    (client, received)
}

fn certificate() -> CertificateFingerprint {
    CertificateFingerprint::of(b"certificate")
}

/// 요청해 보고 화면에 보일 문장을 돌려준다. 성공하면 시험 실패.
async fn refused(start: (StatusCode, String), reveal: (StatusCode, String)) -> String {
    let (stream, _received) = host(start, reveal);
    match exchange(stream, certificate(), "접수 노트북").await {
        Ok(_) => panic!("거절되어야 함"),
        Err(error) => error.into_message(),
    }
}

#[tokio::test]
async fn br_k18_code_comes_from_certificate_and_both_nonces() {
    let (stream, received) = host(started(), revealed());

    let requested = exchange(stream, certificate(), "접수 노트북")
        .await
        .unwrap_or_else(|error| panic!("{}", error.into_message()));

    let start = received.recv().unwrap();
    let reveal = received.recv().unwrap();
    assert_eq!(start.path, "/api/approval/start");
    assert_eq!(start.body["name"], "접수 노트북");
    assert_eq!(start.version.as_deref(), Some(version::CURRENT));
    assert_eq!(start.token, None);
    assert_eq!(reveal.path, "/api/approval/reveal");
    assert_eq!(reveal.token, Some(requested.token));
    // 봉인한 난수를 그대로 밝혔다
    let nonce = ApprovalNonce::parse(reveal.body["nonce"].as_str().unwrap())
        .unwrap_or_else(|error| panic!("{error}"));
    assert_eq!(start.body["commitment"], nonce.commitment().to_string());
    let host_nonce = ApprovalNonce::from_random(HOST_NONCE);
    assert_eq!(
        requested.code,
        ApprovalCode::agree(certificate(), nonce, host_nonce)
    );
}

#[tokio::test]
async fn refusal_shows_message_from_host() {
    let too_many = json!({ "message": "요청이 많습니다", "fields": [] }).to_string();
    let wrong_name = json!({
        "message": "입력한 값을 확인해 주세요",
        "fields": [{ "field": "name", "message": "이름을 넣어 주세요" }],
    })
    .to_string();

    assert_eq!(
        refused(
            (StatusCode::TOO_MANY_REQUESTS, too_many.clone()),
            revealed()
        )
        .await,
        "요청이 많습니다"
    );
    assert_eq!(
        refused((StatusCode::UNPROCESSABLE_ENTITY, wrong_name), revealed()).await,
        "이름을 넣어 주세요"
    );
    // 난수를 밝힐 때 거절당해도 같다
    assert_eq!(
        refused(started(), (StatusCode::CONFLICT, too_many)).await,
        "요청이 많습니다"
    );
}

#[tokio::test]
async fn strange_answer_is_not_trusted() {
    let failed = "호스트에 승인을 요청하지 못했습니다";
    let bad_nonce = json!({ "token": "ab", "hostNonce": "ab" }).to_string();
    let too_big = "가".repeat(MAX_RESPONSE_BYTES);

    for body in ["뜻 모를 답".to_owned(), bad_nonce, too_big] {
        let message = refused((StatusCode::CREATED, body), revealed()).await;
        assert!(message.starts_with(failed), "{message}");
    }
}

#[tokio::test]
async fn unconnected_tunnel_cannot_request_and_saves_nothing() {
    let dir = tempfile::tempdir().unwrap();

    let result = request_approval(&Tunnel::new(0, 1), dir.path(), "접수 노트북").await;

    assert!(result.is_err());
    assert!(read(dir.path()).device_token.is_none());
}
