//! 기관 이름의 SQL. 기관은 하나라 테이블에 줄이 하나뿐이다.

use baeum_domain::OrganizationName;
use sqlx::{SqliteExecutor, SqlitePool};
use time::OffsetDateTime;

use crate::infra::db::timestamp_text;

/// 기관 이름. 아직 넣지 않았으면 `None`.
pub async fn name(pool: &SqlitePool) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT name FROM organization")
        .fetch_optional(pool)
        .await
}

/// 기관 이름을 저장한다. 이미 있으면 바꾼다.
///
/// 처음 설정은 첫 관리자와 한 트랜잭션에서 저장하므로, 연결 묶음과 트랜잭션을 모두 받는다.
pub async fn save_name(
    executor: impl SqliteExecutor<'_>,
    name: &OrganizationName,
    now: OffsetDateTime,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO organization (id, name, updated_at) VALUES (1, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at",
    )
    .bind(name.as_str())
    .bind(timestamp_text(now))
    .execute(executor)
    .await?;
    Ok(())
}
