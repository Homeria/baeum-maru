//! 암호화된(TLS) 연결 받기(BR-K18, ADR 0029).

use std::io;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::serve::Listener;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;
use tokio_rustls::TlsAcceptor;
use tokio_rustls::rustls::crypto::aws_lc_rs;
use tokio_rustls::rustls::pki_types::{CertificateDer, PrivatePkcs8KeyDer};
use tokio_rustls::rustls::{self, ServerConfig, version};
use tokio_rustls::server::TlsStream;

use crate::infra::host_certificate::HostCertificate;

/// 암호화 준비(인사, handshake)를 이만큼 기다린다. 연결만 하고 가만히 있는 상대를 끊는다.
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);

/// 준비를 마치고 서버가 가져가기를 기다리는 연결 수.
const READY_CONNECTIONS: usize = 16;

/// 준비를 마친 연결과 상대 주소.
type Ready = (TlsStream<TcpStream>, SocketAddr);

/// 암호화된 연결만 내주는 리스너.
pub(super) struct TlsListener {
    ready: mpsc::Receiver<Ready>,
    addr: SocketAddr,
}

impl TlsListener {
    /// `tcp`로 들어오는 연결마다 `certificate`로 암호화를 준비한다.
    ///
    /// 연결마다 따로 준비해서, 하나가 느려도 다른 연결이 기다리지 않는다.
    ///
    /// # Errors
    ///
    /// 주소를 읽지 못하거나 인증서를 쓸 수 없으면 오류.
    pub(super) fn new(tcp: TcpListener, certificate: HostCertificate) -> io::Result<Self> {
        let addr = tcp.local_addr()?;
        let acceptor = acceptor(certificate).map_err(io::Error::other)?;
        let (sender, ready) = mpsc::channel(READY_CONNECTIONS);
        tokio::spawn(accept_all(tcp, acceptor, sender));
        Ok(TlsListener { ready, addr })
    }
}

impl Listener for TlsListener {
    type Io = TlsStream<TcpStream>;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> Ready {
        match self.ready.recv().await {
            Some(ready) => ready,
            // 받는 일이 멈췄다. 이 약속(trait)에는 오류가 없어 더 주지 않고 기다린다
            None => std::future::pending().await,
        }
    }

    fn local_addr(&self) -> io::Result<SocketAddr> {
        Ok(self.addr)
    }
}

fn acceptor(certificate: HostCertificate) -> Result<TlsAcceptor, rustls::Error> {
    let chain = vec![CertificateDer::from(certificate.certificate)];
    let key = PrivatePkcs8KeyDer::from(certificate.private_key);
    // 앱끼리만 주고받으니 가장 새 버전(TLS 1.3)만 쓴다
    let config = ServerConfig::builder_with_provider(Arc::new(aws_lc_rs::default_provider()))
        .with_protocol_versions(&[&version::TLS13])?
        .with_no_client_auth()
        .with_single_cert(chain, key.into())?;
    Ok(TlsAcceptor::from(Arc::new(config)))
}

/// 연결을 받아 하나씩 준비를 맡긴다. 서버가 멈추면(받는 쪽이 사라지면) 끝난다.
async fn accept_all(mut tcp: TcpListener, acceptor: TlsAcceptor, sender: mpsc::Sender<Ready>) {
    loop {
        let (stream, peer) = tokio::select! {
            // axum의 accept는 오류가 나면 잠깐 쉬고 다시 받는다
            accepted = Listener::accept(&mut tcp) => accepted,
            () = sender.closed() => return,
        };
        let acceptor = acceptor.clone();
        let sender = sender.clone();
        tokio::spawn(async move {
            match tokio::time::timeout(HANDSHAKE_TIMEOUT, acceptor.accept(stream)).await {
                // 그사이 서버가 멈췄으면 연결을 버린다
                Ok(Ok(stream)) => drop(sender.send((stream, peer)).await),
                Ok(Err(error)) => tracing::debug!(%error, "암호화되지 않았거나 잘못된 연결"),
                Err(_) => tracing::debug!("암호화 준비가 너무 오래 걸린 연결"),
            }
        });
    }
}

#[cfg(test)]
mod tests;
