//! 호스트 인증서(BR-K18, ADR 0029). `host_certificate` 표의 한 줄이다.
//!
//! 비밀 키는 로그와 응답에 내보내지 않는다.

use sqlx::SqlitePool;
use time::OffsetDateTime;

use crate::infra::db::timestamp_text;

/// 인증서에 적는 이름. 접속하는 PC는 이름이 아니라 지문을 본다.
const NAME: &str = "baeum-maru";

/// 호스트 인증서를 준비하지 못했다.
#[derive(Debug, thiserror::Error)]
pub enum HostCertificateError {
    #[error("호스트 인증서를 만들지 못했습니다: {0}")]
    Create(#[from] rcgen::Error),
    #[error("호스트 인증서를 읽거나 저장하지 못했습니다: {0}")]
    Db(#[from] sqlx::Error),
}

/// 호스트 인증서가 없으면 만들어 저장한다. 이미 있으면 그대로 둔다.
///
/// 바뀌면 승인받은 PC가 모두 다시 승인받아야 해서, 있는 것을 덮어쓰지 않는다.
///
/// # Errors
///
/// 읽거나 만들거나 저장하지 못하면 오류.
pub async fn ensure(pool: &SqlitePool, now: OffsetDateTime) -> Result<(), HostCertificateError> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM host_certificate)")
        .fetch_one(pool)
        .await?;
    if exists {
        return Ok(());
    }
    let created = rcgen::generate_simple_self_signed([NAME.to_owned()])?;
    sqlx::query(
        "INSERT INTO host_certificate (id, certificate, private_key, created_at)
         VALUES (1, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
    )
    .bind(created.cert.der().as_ref())
    .bind(created.signing_key.serialize_der())
    .bind(timestamp_text(now))
    .execute(pool)
    .await?;
    tracing::info!("호스트 인증서 만듦");
    Ok(())
}

#[cfg(test)]
mod tests;
