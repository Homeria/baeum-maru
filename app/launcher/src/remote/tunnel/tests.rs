use std::sync::Arc;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_rustls::TlsAcceptor;
use tokio_rustls::rustls::ServerConfig;
use tokio_rustls::rustls::crypto::aws_lc_rs;
use tokio_rustls::rustls::pki_types::PrivatePkcs8KeyDer;

use super::*;

/// 받은 글자를 앞에 이름을 붙여 돌려주는 가짜 호스트. 포트와 인증서 지문을 돌려준다.
async fn host(name: &'static str) -> (u16, String) {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    (port, serve(listener, name))
}

/// `listener`에서 가짜 호스트를 띄우고 인증서 지문을 돌려준다.
fn serve(listener: TcpListener, name: &'static str) -> String {
    let made = rcgen::generate_simple_self_signed(["test".to_owned()]).unwrap();
    let fingerprint = CertificateFingerprint::of(made.cert.der()).to_string();
    let key = PrivatePkcs8KeyDer::from(made.signing_key.serialize_der());
    let config = ServerConfig::builder_with_provider(Arc::new(aws_lc_rs::default_provider()))
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(vec![made.cert.der().clone()], key.into())
        .unwrap();
    let acceptor = TlsAcceptor::from(Arc::new(config));
    tokio::spawn(async move {
        while let Ok((tcp, _)) = listener.accept().await {
            // 지문만 알아보고 끊는 연결은 건너뛴다
            let Ok(mut stream) = acceptor.accept(tcp).await else {
                continue;
            };
            let mut question = [0; 4];
            if stream.read_exact(&mut question).await.is_ok() {
                stream.write_all(name.as_bytes()).await.unwrap();
                stream.write_all(&question).await.unwrap();
                stream.shutdown().await.unwrap();
            }
        }
    });
    fingerprint
}

/// 통로의 입구로 `ping`을 보내고 답을 읽는다. 끊기면 빈 글자.
async fn ask(tunnel: &Tunnel) -> String {
    let entrance = tunnel.open().await.unwrap();
    let mut stream = TcpStream::connect(entrance).await.unwrap();
    let mut answer = String::new();
    if stream.write_all(b"ping").await.is_ok() && stream.read_to_string(&mut answer).await.is_err()
    {
        answer.clear();
    }
    answer
}

async fn connect(tunnel: &Tunnel, approved: Option<&str>) -> HostConnection {
    tunnel
        .connect("127.0.0.1".to_owned(), approved)
        .await
        .unwrap()
}

#[tokio::test]
async fn br_k18_relays_to_host_and_back() {
    let (port, fingerprint) = host("host:").await;
    let tunnel = Tunnel::new(0, port);

    assert_eq!(connect(&tunnel, None).await, HostConnection::Connected);
    assert_eq!(ask(&tunnel).await, "host:ping");
    // 승인받은 뒤에는 기억한 지문으로 붙는다
    assert_eq!(
        connect(&tunnel, Some(&fingerprint)).await,
        HostConnection::Connected
    );
    assert_eq!(ask(&tunnel).await, "host:ping");
}

#[tokio::test]
async fn br_k18_does_not_connect_to_host_with_other_certificate() {
    let (_, approved) = host("approved:").await;
    let (fake_port, _) = host("fake:").await;
    let tunnel = Tunnel::new(0, fake_port);

    assert_eq!(
        connect(&tunnel, Some(&approved)).await,
        HostConnection::OtherCertificate
    );
    assert_eq!(ask(&tunnel).await, "");
}

#[tokio::test]
async fn br_k18_refused_host_also_closes_earlier_connection() {
    let (port, _) = host("first:").await;
    let tunnel = Tunnel::new(0, port);
    connect(&tunnel, None).await;

    connect(&tunnel, Some("다른 지문")).await;

    assert_eq!(ask(&tunnel).await, "");
}

#[tokio::test]
async fn br_k18_host_replaced_after_connecting_gets_nothing() {
    let (real_port, _) = host("real:").await;
    let real = tls::fingerprint("127.0.0.1", real_port).await.unwrap();
    let (fake_port, _) = host("fake:").await;
    let tunnel = Tunnel::new(0, fake_port);
    // 이은 뒤에 같은 주소의 호스트가 바뀐 것처럼 만든다
    tunnel.target.send_replace(Some(Target {
        address: "127.0.0.1".to_owned(),
        fingerprint: real,
    }));

    assert_eq!(ask(&tunnel).await, "");
}

#[tokio::test]
async fn host_that_is_off_or_not_encrypted_is_unreachable() {
    let closed = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let closed_port = closed.local_addr().unwrap().port();
    drop(closed);
    let plain = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let plain_port = plain.local_addr().unwrap().port();
    tokio::spawn(async move {
        while let Ok((mut tcp, _)) = plain.accept().await {
            let _ = tcp.write_all(b"HTTP/1.1 400 Bad Request\r\n\r\n").await;
        }
    });

    for port in [closed_port, plain_port] {
        let tunnel = Tunnel::new(0, port);
        assert_eq!(connect(&tunnel, None).await, HostConnection::Unreachable);
    }
}

#[tokio::test]
async fn entrance_is_open_only_to_this_pc() {
    let tunnel = Tunnel::new(0, 1);

    assert!(tunnel.open().await.unwrap().ip().is_loopback());
}
