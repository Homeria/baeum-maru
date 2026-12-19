//! 공용 메모 저장, 목록, 지우기, 30일 지난 메모 정리.

use baeum_domain::{Personal, SharedMemoContent};
use sqlx::{SqliteConnection, SqlitePool};
use time::{Duration, OffsetDateTime};

use crate::infra::db::timestamp_text;

/// BR-N3: 메모가 남는 시간. 달력 날짜가 아니라 쓴 시각에서 30일(720시간)이다.
pub const LIFETIME: Duration = Duration::hours(30 * 24);

/// DB에 저장된 공용 메모 하나. 내용은 로그에 찍히지 않게 감싼다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SharedMemoRecord {
    pub id: i64,
    /// 쓴 직원의 id.
    pub author_id: i64,
    /// 쓴 직원의 이름. 사용 중지한 직원이어도 나온다(BR-K6).
    pub author_name: String,
    pub content: Personal<String>,
    /// UTC, ISO 8601.
    pub created_at: String,
}

/// SELECT에서 이 순서로 칸을 읽는다.
type MemoRow = (i64, i64, String, String, String);

impl From<MemoRow> for SharedMemoRecord {
    fn from((id, author_id, author_name, content, created_at): MemoRow) -> Self {
        SharedMemoRecord {
            id,
            author_id,
            author_name,
            content: Personal::new(content),
            created_at,
        }
    }
}

/// `now`에 이 시각보다 늦게 쓴 메모만 보인다(BR-N3). 정확히 30일 된 메모는 보이지 않는다.
fn visible_after(now: OffsetDateTime) -> String {
    timestamp_text(now - LIFETIME)
}

/// `staff_id`가 쓴 메모를 저장하고 새 `id`를 돌려준다.
pub async fn insert(
    pool: &SqlitePool,
    staff_id: i64,
    content: &SharedMemoContent,
    now: OffsetDateTime,
) -> Result<i64, sqlx::Error> {
    let result =
        sqlx::query("INSERT INTO shared_memos (staff_id, content, created_at) VALUES (?, ?, ?)")
            .bind(staff_id)
            .bind(content.as_str())
            .bind(timestamp_text(now))
            .execute(pool)
            .await?;
    Ok(result.last_insert_rowid())
}

/// `now`에 보이는 메모를 모두 읽는다. 새 메모가 위, 같은 시각이면 id가 큰 쪽이 위.
pub async fn list(
    pool: &SqlitePool,
    now: OffsetDateTime,
) -> Result<Vec<SharedMemoRecord>, sqlx::Error> {
    let rows: Vec<MemoRow> = sqlx::query_as(
        "SELECT memo.id, memo.staff_id, staff.name, memo.content, memo.created_at
         FROM shared_memos AS memo
         JOIN staff ON staff.id = memo.staff_id
         WHERE memo.created_at > ?
         ORDER BY memo.created_at DESC, memo.id DESC",
    )
    .bind(visible_after(now))
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(SharedMemoRecord::from).collect())
}

/// `now`에 보이는 `id`인 메모를 쓴 직원의 id. 없거나 보이지 않으면 `None`.
pub async fn author_of(
    conn: &mut SqliteConnection,
    id: i64,
    now: OffsetDateTime,
) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query_scalar("SELECT staff_id FROM shared_memos WHERE id = ? AND created_at > ?")
        .bind(id)
        .bind(visible_after(now))
        .fetch_optional(conn)
        .await
}

/// `id`인 메모를 지운다. 지웠으면 `true`, 없으면 `false`.
pub async fn delete(conn: &mut SqliteConnection, id: i64) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("DELETE FROM shared_memos WHERE id = ?")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(result.rows_affected() > 0)
}

/// `now`에 쓴 지 30일이 지난 메모를 DB에서 지우고 지운 개수를 돌려준다(BR-N3).
///
/// 읽을 때 이미 걸러져 보이지 않으니, 이 함수는 자리를 비우는 일만 한다.
pub async fn delete_expired(pool: &SqlitePool, now: OffsetDateTime) -> Result<u64, sqlx::Error> {
    let result = sqlx::query("DELETE FROM shared_memos WHERE created_at <= ?")
        .bind(visible_after(now))
        .execute(pool)
        .await?;
    Ok(result.rows_affected())
}
