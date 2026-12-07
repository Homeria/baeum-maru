use std::net::Ipv4Addr;

use time::macros::datetime;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio_rustls::TlsConnector;
use tokio_rustls::rustls::pki_types::ServerName;
use tokio_rustls::rustls::{ClientConfig, RootCertStore};

use super::*;
use crate::infra::host_certificate;
use crate::serve::serve_tls;
use crate::test_support::http::app_without_staff;

const REQUEST: &[u8] =
    b"GET /api/version HTTP/1.1\r\nhost: baeum-maru\r\nconnection: close\r\n\r\n";

/// 암호화 포트를 열어 서버를 띄운다. 서버 주소와, 그 인증서만 믿는 설정을 돌려준다.
async fn start() -> (tempfile::TempDir, SocketAddr, TlsConnector) {
    let (dir, db, router) = app_without_staff().await;
    let certificate = host_certificate::load_or_create(&db, datetime!(2026-12-08 00:00 UTC))
        .await
        .unwrap();
    let connector = trusting(&certificate);
    let tcp = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let addr = tcp.local_addr().unwrap();
    tokio::spawn(serve_tls(tcp, certificate, router));
    (dir, addr, connector)
}

fn trusting(certificate: &HostCertificate) -> TlsConnector {
    let mut roots = RootCertStore::empty();
    roots
        .add(CertificateDer::from(certificate.certificate.clone()))
        .unwrap();
    let config = ClientConfig::builder_with_provider(Arc::new(aws_lc_rs::default_provider()))
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_root_certificates(roots)
        .with_no_client_auth();
    TlsConnector::from(Arc::new(config))
}

async fn connect(addr: SocketAddr, connector: &TlsConnector) -> io::Result<String> {
    let tcp = TcpStream::connect(addr).await?;
    let name = ServerName::try_from("baeum-maru").unwrap();
    exchange(connector.connect(name, tcp).await?).await
}

/// 버전을 묻고 응답을 글자로 읽는다.
async fn exchange(mut stream: impl AsyncRead + AsyncWrite + Unpin) -> io::Result<String> {
    stream.write_all(REQUEST).await?;
    let mut response = Vec::new();
    stream.read_to_end(&mut response).await?;
    Ok(String::from_utf8_lossy(&response).into_owned())
}

#[tokio::test]
async fn br_k18_answers_encrypted_request() {
    let (_dir, addr, connector) = start().await;

    let response = connect(addr, &connector).await.unwrap();

    assert!(response.starts_with("HTTP/1.1 200"), "{response}");
}

#[tokio::test]
async fn br_k18_does_not_answer_plain_request() {
    let (_dir, addr, _connector) = start().await;

    let tcp = TcpStream::connect(addr).await.unwrap();
    // 끊기거나 TLS 경고만 온다
    let response = exchange(tcp).await.unwrap_or_default();

    assert!(!response.contains("HTTP/1.1"), "{response}");
}

#[tokio::test]
async fn br_k18_other_certificate_is_refused_by_client() {
    let (_dir, addr, _connector) = start().await;
    let (_other_dir, _other_addr, other) = start().await;

    assert!(connect(addr, &other).await.is_err());
}

#[tokio::test]
async fn silent_connection_does_not_hold_up_others() {
    let (_dir, addr, connector) = start().await;
    let _silent = TcpStream::connect(addr).await.unwrap();

    let response = tokio::time::timeout(Duration::from_secs(5), connect(addr, &connector))
        .await
        .unwrap()
        .unwrap();

    assert!(response.starts_with("HTTP/1.1 200"), "{response}");
}
