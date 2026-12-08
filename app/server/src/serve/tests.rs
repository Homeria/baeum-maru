use axum::routing::get;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use super::*;

#[test]
fn br_k18_other_pcs_reach_only_encrypted_port() {
    assert!(HTTP_ADDR.ip().is_loopback());
    assert!(TLS_ADDR.ip().is_unspecified());
}

/// `host`를 `Host` 머리글에 실어 요청하고 응답의 첫 줄을 돌려준다.
async fn status_line(addr: SocketAddr, host: &str) -> String {
    let mut stream = TcpStream::connect(addr).await.unwrap();
    let request = format!("GET / HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();
    response.lines().next().unwrap().to_owned()
}

#[tokio::test]
async fn http_port_refuses_requests_for_other_sites() {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let addr = listener.local_addr().unwrap();
    let app = Router::new().route("/", get(|| async { "ok" }));
    tokio::spawn(serve_http(listener, app));

    let own = status_line(addr, &addr.to_string()).await;
    let other = status_line(addr, "evil.example:47800").await;

    assert!(own.contains("200"), "{own}");
    assert!(other.contains("421"), "{other}");
}
