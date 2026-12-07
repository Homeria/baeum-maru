//! 서버 띄우기: 포트를 열고, 요청 보낸 PC의 주소를 붙여 [`crate::router`]로 넘긴다.
//!
//! 포트를 여는 곳은 여기 하나다. 요청 보낸 PC의 주소(호스트 자신인지 확인, BR-L6)도 여기서 붙인다.

mod tls;

use std::io;
use std::net::{Ipv4Addr, SocketAddr};

use axum::Router;
use axum::serve::ListenerExt;
use sqlx::SqlitePool;
use time::OffsetDateTime;
use tokio::net::TcpListener;

use self::tls::TlsListener;
use crate::features::backups::service::Backups;
use crate::infra::host_certificate::{self, HostCertificate};
use crate::infra::version::Version;
use crate::router::{AppState, router};

/// HTTP 포트(ADR 0004).
pub const PORT: u16 = 47800;

/// 다른 PC가 암호화해서(TLS) 붙는 포트(ADR 0029).
pub const TLS_PORT: u16 = 47801;

/// 요청을 받는 주소. 같은 네트워크의 다른 PC도 붙도록 모든 주소에서 받는다(ADR 0001).
///
/// 같은 Wi-Fi의 누구든 요청할 수 있으므로, 승인한 기기가 아니면 승인 요청과 버전 확인 말고는
/// 받지 않는다(BR-K14, [`crate::features::auth::middleware::require_device`]).
// TODO(#189): 화면이 암호화 통로로 옮기면 HTTP 포트는 이 PC의 요청만 받는다
const LISTEN_ADDR: Ipv4Addr = Ipv4Addr::UNSPECIFIED;

/// 서버를 띄워 끝날 때까지 돈다. 포트를 열지 못하면 로그만 남긴다.
pub async fn serve(host: Version, db: SqlitePool, backups: Backups) {
    // 두 포트가 같은 변경 알림을 쓰도록 라우터는 하나만 만든다
    let app = router(AppState::new(host, db.clone(), backups));
    let http = async {
        if let Err(error) = listen(app.clone()).await {
            tracing::error!(%error, "서버를 시작하지 못했습니다 (포트 {PORT})");
        }
    };
    let tls = async {
        if let Err(error) = listen_tls(&db, app.clone()).await {
            tracing::error!(%error, "다른 PC의 접속을 받지 못합니다 (포트 {TLS_PORT})");
        }
    };
    tokio::join!(http, tls);
}

async fn listen(app: Router) -> io::Result<()> {
    let addr = SocketAddr::from((LISTEN_ADDR, PORT));
    let listener = TcpListener::bind(addr).await?;
    tracing::info!(%addr, version = crate::infra::version::CURRENT, "서버 시작");
    // 처리 함수가 요청을 보낸 PC의 주소를 알게 한다 (BR-L6, auth::middleware::Client)
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}

async fn listen_tls(db: &SqlitePool, app: Router) -> io::Result<()> {
    let certificate = host_certificate::load_or_create(db, OffsetDateTime::now_utc())
        .await
        .map_err(io::Error::other)?;
    let addr = SocketAddr::from((LISTEN_ADDR, TLS_PORT));
    let listener = TcpListener::bind(addr).await?;
    tracing::info!(%addr, "암호화 포트 열림");
    serve_tls(listener, certificate, app).await
}

/// `tcp`로 암호화된 연결만 받아 `app`으로 넘긴다.
async fn serve_tls(tcp: TcpListener, certificate: HostCertificate, app: Router) -> io::Result<()> {
    // 작은 응답을 모으지 않고 바로 보낸다. axum은 tap_io를 거친 리스너에서만 상대 주소를 꺼내 준다
    let listener = TlsListener::new(tcp, certificate)?.tap_io(|stream| {
        if let Err(error) = stream.get_ref().0.set_nodelay(true) {
            tracing::debug!(%error, "바로 보내기를 켜지 못했습니다");
        }
    });
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}

#[cfg(test)]
mod tests;
