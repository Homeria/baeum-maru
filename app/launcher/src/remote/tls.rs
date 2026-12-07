//! 호스트와 암호화된(TLS) 연결 맺기(BR-K18, ADR 0029).
//!
//! 호스트가 직접 만든 인증서라 이름과 유효기간은 보지 않고 지문을 본다.

use std::io;
use std::sync::Arc;
use std::time::Duration;

use baeum_domain::CertificateFingerprint;
use tokio::net::TcpStream;
use tokio_rustls::TlsConnector;
use tokio_rustls::client::TlsStream;
use tokio_rustls::rustls::client::danger::{
    HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier,
};
use tokio_rustls::rustls::crypto::{
    CryptoProvider, aws_lc_rs, verify_tls12_signature, verify_tls13_signature,
};
use tokio_rustls::rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use tokio_rustls::rustls::{
    CertificateError, ClientConfig, DigitallySignedStruct, Error, SignatureScheme, version,
};

/// 연결과 암호화 준비를 모두 마칠 때까지 기다리는 시간.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);

/// 호스트의 이름. 인증서를 이름으로 확인하지 않으므로 무엇이든 된다.
const HOST_NAME: &str = "baeum-maru";

/// 호스트의 인증서 지문을 알아본다. 아무것도 보내지 않고 끊는다.
///
/// # Errors
///
/// 호스트에 닿지 못하거나 암호화해서 붙지 못하면 오류.
pub(super) async fn fingerprint(address: &str, port: u16) -> io::Result<CertificateFingerprint> {
    let stream = open(address, port, None).await?;
    let (_, connection) = stream.get_ref();
    connection
        .peer_certificates()
        .and_then(|chain| chain.first())
        .map(|certificate| CertificateFingerprint::of(certificate))
        .ok_or_else(|| io::Error::other("호스트가 인증서를 보내지 않았습니다"))
}

/// 인증서 지문이 `expected`인 호스트에 붙는다.
///
/// # Errors
///
/// 호스트에 닿지 못하거나, 암호화해서 붙지 못하거나, 지문이 다르면 오류.
pub(super) async fn connect(
    address: &str,
    port: u16,
    expected: CertificateFingerprint,
) -> io::Result<TlsStream<TcpStream>> {
    open(address, port, Some(expected)).await
}

async fn open(
    address: &str,
    port: u16,
    expected: Option<CertificateFingerprint>,
) -> io::Result<TlsStream<TcpStream>> {
    let connector = connector(expected).map_err(io::Error::other)?;
    let name = ServerName::try_from(HOST_NAME).map_err(io::Error::other)?;
    let connecting = async {
        let tcp = TcpStream::connect((address, port)).await?;
        tcp.set_nodelay(true)?;
        connector.connect(name, tcp).await
    };
    tokio::time::timeout(CONNECT_TIMEOUT, connecting).await?
}

fn connector(expected: Option<CertificateFingerprint>) -> Result<TlsConnector, Error> {
    let provider = Arc::new(aws_lc_rs::default_provider());
    let verifier = HostVerifier {
        expected,
        provider: Arc::clone(&provider),
    };
    let config = ClientConfig::builder_with_provider(provider)
        .with_protocol_versions(&[&version::TLS13])?
        // rustls는 인증서 확인을 바꾸는 것을 모두 위험(dangerous)하다고 부른다. 지문으로 확인한다
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(verifier))
        .with_no_client_auth();
    Ok(TlsConnector::from(Arc::new(config)))
}

/// 호스트의 인증서를 지문으로 확인한다.
#[derive(Debug)]
struct HostVerifier {
    /// 없으면 어느 인증서든 받는다. 지문을 알아볼 때만 쓴다.
    expected: Option<CertificateFingerprint>,
    provider: Arc<CryptoProvider>,
}

impl ServerCertVerifier for HostVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, Error> {
        let seen = CertificateFingerprint::of(end_entity);
        if self.expected.is_none_or(|expected| expected == seen) {
            Ok(ServerCertVerified::assertion())
        } else {
            Err(CertificateError::ApplicationVerificationFailure.into())
        }
    }

    // 인증서는 누구나 베낄 수 있다. 그 비밀 키까지 가졌는지 서명으로 확인한다

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, Error> {
        let algorithms = &self.provider.signature_verification_algorithms;
        verify_tls12_signature(message, cert, dss, algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, Error> {
        let algorithms = &self.provider.signature_verification_algorithms;
        verify_tls13_signature(message, cert, dss, algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider
            .signature_verification_algorithms
            .supported_schemes()
    }
}
