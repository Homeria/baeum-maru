//! 호스트 인증서(BR-K18, ADR 0029). `host_certificate` 표의 한 줄이다.
//!
//! 비밀 키는 로그와 응답에 내보내지 않는다.

use baeum_domain::CertificateFingerprint;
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

/// 호스트 인증서와 비밀 키.
// 비밀 키가 담겨 Debug를 만들지 않는다 (로그에 찍히지 않게)
#[derive(sqlx::FromRow)]
pub struct HostCertificate {
    /// DER. 접속하는 PC에 보낸다.
    pub certificate: Vec<u8>,
    /// PKCS#8 DER. 호스트 밖으로 내보내지 않는다.
    pub private_key: Vec<u8>,
}

impl HostCertificate {
    /// 인증서의 지문.
    pub fn fingerprint(&self) -> CertificateFingerprint {
        CertificateFingerprint::of(&self.certificate)
    }
}

/// 호스트 인증서를 읽는다. 없으면 만들어 저장한다.
///
/// 바뀌면 승인받은 PC가 모두 다시 승인받아야 해서, 있는 것을 덮어쓰지 않는다.
///
/// # Errors
///
/// 읽거나 만들거나 저장하지 못하면 오류.
pub async fn load_or_create(
    pool: &SqlitePool,
    now: OffsetDateTime,
) -> Result<HostCertificate, HostCertificateError> {
    if let Some(stored) = load(pool).await? {
        return Ok(stored);
    }
    let created = rcgen::generate_simple_self_signed([NAME.to_owned()])?;
    let created = HostCertificate {
        certificate: created.cert.der().to_vec(),
        private_key: created.signing_key.serialize_der(),
    };
    sqlx::query(
        "INSERT INTO host_certificate (id, certificate, private_key, created_at)
         VALUES (1, ?, ?, ?)",
    )
    .bind(&created.certificate)
    .bind(&created.private_key)
    .bind(timestamp_text(now))
    .execute(pool)
    .await?;
    tracing::info!("호스트 인증서 만듦");
    Ok(created)
}

async fn load(pool: &SqlitePool) -> sqlx::Result<Option<HostCertificate>> {
    sqlx::query_as("SELECT certificate, private_key FROM host_certificate")
        .fetch_optional(pool)
        .await
}

#[cfg(test)]
mod tests;
