//! 서버 띄우기: 포트를 열고, 요청 보낸 PC의 주소를 붙여 [`crate::router`]로 넘긴다.
//!
//! 포트를 여는 곳은 여기 하나다. TLS(HTTPS)를 붙일 때는 TCP 대신 TLS로 받는 부분만 바꾼다
//! (ADR 0003의 7단계). 요청 보낸 PC의 주소(호스트 자신인지 확인, BR-L6)는 계속 여기서 붙인다.

use std::net::{Ipv4Addr, SocketAddr};

use sqlx::SqlitePool;
use time::OffsetDateTime;

use crate::features::backups::service::Backups;
use crate::infra::host_certificate;
use crate::infra::version::Version;
use crate::router::{AppState, router};

/// ADR 0004: 포트 47800 고정.
pub const PORT: u16 = 47800;

/// 요청을 받는 주소. 같은 네트워크의 다른 PC도 붙도록 모든 주소에서 받는다(ADR 0001).
///
/// 같은 Wi-Fi의 누구든 요청할 수 있으므로, 승인한 기기가 아니면 승인 요청과 버전 확인 말고는
/// 받지 않는다(BR-K14, [`crate::features::auth::middleware::require_device`]).
const LISTEN_ADDR: Ipv4Addr = Ipv4Addr::UNSPECIFIED;

/// 서버를 띄워 끝날 때까지 돈다. 포트를 열지 못하면 로그만 남긴다.
pub async fn serve(host: Version, db: SqlitePool, backups: Backups) {
    if let Err(error) = listen(host, db, backups).await {
        tracing::error!(%error, "서버를 시작하지 못했습니다 (포트 {PORT})");
    }
}

async fn listen(host: Version, db: SqlitePool, backups: Backups) -> Result<(), std::io::Error> {
    // BR-K18: 다른 PC와 암호화해서 주고받을 인증서. 처음 켤 때 만든다
    if let Err(error) = host_certificate::ensure(&db, OffsetDateTime::now_utc()).await {
        tracing::error!(%error, "호스트 인증서를 준비하지 못했습니다");
    }
    let addr = SocketAddr::from((LISTEN_ADDR, PORT));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(%addr, version = crate::infra::version::CURRENT, "서버 시작");
    // 처리 함수가 요청을 보낸 PC의 주소를 알게 한다 (BR-L6, auth::middleware::Client)
    let app = router(AppState::new(host, db, backups))
        .into_make_service_with_connect_info::<SocketAddr>();
    axum::serve(listener, app).await?;
    Ok(())
}

#[cfg(test)]
mod tests;
