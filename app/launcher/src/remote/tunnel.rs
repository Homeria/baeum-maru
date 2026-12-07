//! 암호화 통로(ADR 0029): 이 PC의 화면이 보낸 요청을 암호화해 호스트에 넘긴다.
//!
//! 화면(웹뷰)은 호스트가 직접 만든 인증서를 믿지 않아서 앱이 대신 붙는다. 통로는 이 PC에서만
//! 닿고, 오가는 내용을 읽거나 바꾸거나 로그에 남기지 않는다.

use std::io;
use std::net::{Ipv4Addr, SocketAddr};
use std::time::Duration;

use baeum_domain::CertificateFingerprint;
use tokio::io::copy_bidirectional;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{OnceCell, watch};
use tokio_rustls::client::TlsStream;

use super::tls;

/// 통로의 입구가 연결을 받지 못했을 때 쉬는 시간.
const ACCEPT_RETRY: Duration = Duration::from_secs(1);

/// 호스트에 이어 본 결과.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum HostConnection {
    /// 이어졌다. 이제 통로로 요청하면 이 호스트로 간다.
    Connected,
    /// 닿지 않거나 암호화해서 붙지 못했다.
    Unreachable,
    /// 승인받은 호스트와 인증서가 다르다(BR-K18).
    OtherCertificate,
}

/// 통로가 이어진 호스트.
#[derive(Debug, Clone)]
struct Target {
    address: String,
    fingerprint: CertificateFingerprint,
}

/// 암호화 통로. 처음 호스트에 이어질 때 입구를 연다.
#[derive(Debug)]
pub(crate) struct Tunnel {
    entrance: SocketAddr,
    host_port: u16,
    /// 입구의 주소. 열었을 때만 있다.
    opened: OnceCell<SocketAddr>,
    target: watch::Sender<Option<Target>>,
}

impl Tunnel {
    /// 이 PC의 `port`가 입구이고 호스트의 `host_port`로 나가는 통로. 아직 열지 않는다.
    pub(crate) fn new(port: u16, host_port: u16) -> Self {
        Tunnel {
            entrance: SocketAddr::from((Ipv4Addr::LOCALHOST, port)),
            host_port,
            opened: OnceCell::new(),
            target: watch::Sender::new(None),
        }
    }

    /// `address`의 호스트에 통로를 잇는다. `approved`는 승인받은 호스트의 인증서 지문이다.
    ///
    /// 아직 승인받지 않았으면(`None`) 지금 만난 인증서를 기억해, 다시 이을 때까지 그 호스트와만
    /// 주고받는다. 이어지지 않으면 통로를 막아, 전에 이어 둔 호스트로 요청이 가지 않게 한다.
    ///
    /// # Errors
    ///
    /// 이 PC에 입구를 열지 못하면 오류.
    pub(crate) async fn connect(
        &self,
        address: String,
        approved: Option<&str>,
    ) -> io::Result<HostConnection> {
        self.open().await?;
        self.target.send_replace(None);
        let fingerprint = match tls::fingerprint(&address, self.host_port).await {
            Ok(fingerprint) => fingerprint,
            Err(error) => {
                tracing::info!(%error, "호스트에 닿지 못했습니다");
                return Ok(HostConnection::Unreachable);
            }
        };
        if approved.is_some_and(|approved| approved != fingerprint.to_string()) {
            tracing::warn!("승인받은 호스트와 인증서가 다릅니다");
            return Ok(HostConnection::OtherCertificate);
        }
        self.target.send_replace(Some(Target {
            address,
            fingerprint,
        }));
        Ok(HostConnection::Connected)
    }

    /// 이어진 호스트와 새로 연결하고 그 인증서 지문을 함께 돌려준다.
    ///
    /// # Errors
    ///
    /// 이어진 호스트가 없거나 붙지 못하면 오류.
    pub(super) async fn host_stream(
        &self,
    ) -> io::Result<(TlsStream<TcpStream>, CertificateFingerprint)> {
        let target = self.target.borrow().clone();
        let Target {
            address,
            fingerprint,
        } = target.ok_or(io::ErrorKind::NotConnected)?;
        let stream = tls::connect(&address, self.host_port, fingerprint).await?;
        Ok((stream, fingerprint))
    }

    /// 입구를 연다. 이미 열었으면 그대로 둔다.
    async fn open(&self) -> io::Result<SocketAddr> {
        self.opened
            .get_or_try_init(|| async {
                let listener = TcpListener::bind(self.entrance).await?;
                let addr = listener.local_addr()?;
                tokio::spawn(relay_all(listener, self.target.subscribe(), self.host_port));
                Ok(addr)
            })
            .await
            .copied()
    }
}

/// 입구로 들어온 연결마다 호스트와 이어 준다. 통로(`Tunnel`)가 사라지면 끝난다.
async fn relay_all(
    listener: TcpListener,
    mut target: watch::Receiver<Option<Target>>,
    host_port: u16,
) {
    loop {
        let accepted = tokio::select! {
            accepted = listener.accept() => accepted,
            changed = target.changed() => match changed {
                Ok(()) => continue,
                Err(_) => return,
            },
        };
        match accepted {
            Ok((client, _)) => {
                // 이어진 호스트가 없으면 연결을 버린다. 화면은 호스트에 닿지 못한 것으로 안다
                if let Some(target) = target.borrow().clone() {
                    tokio::spawn(relay(client, target, host_port));
                }
            }
            Err(error) => {
                tracing::warn!(%error, "통로의 입구에서 연결을 받지 못했습니다");
                tokio::time::sleep(ACCEPT_RETRY).await;
            }
        }
    }
}

/// 연결 하나를 호스트와 잇는다. 어느 쪽이든 끊으면 끝난다.
async fn relay(mut client: TcpStream, target: Target, host_port: u16) {
    let relayed = async {
        client.set_nodelay(true)?;
        let mut host = tls::connect(&target.address, host_port, target.fingerprint).await?;
        copy_bidirectional(&mut client, &mut host).await
    };
    if let Err(error) = relayed.await {
        tracing::debug!(%error, "통로의 연결이 끊겼습니다");
    }
}

#[cfg(test)]
mod tests;
