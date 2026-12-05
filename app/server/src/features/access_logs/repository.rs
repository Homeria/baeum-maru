//! 접속 기록 읽기(BR-K13). 남기기는 [`crate::infra::access_log`]가 한다.

use sqlx::SqlitePool;
use time::OffsetDateTime;

use crate::infra::access_log::AccessEvent;

/// 접속 기록 한 줄.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccessLogRecord {
    pub id: i64,
    pub occurred_at: OffsetDateTime,
    /// 고른 직원이 없는 실패면 `None`.
    pub staff_id: Option<i64>,
    pub staff_name: Option<String>,
    /// 어느 기기의 일인지. 호스트 PC 자신이면 `None`.
    pub device_name: Option<String>,
    pub event: AccessEvent,
}

#[derive(sqlx::FromRow)]
struct AccessLogRow {
    id: i64,
    occurred_at: OffsetDateTime,
    staff_id: Option<i64>,
    staff_name: Option<String>,
    device_name: Option<String>,
    event: String,
}

impl TryFrom<AccessLogRow> for AccessLogRecord {
    type Error = sqlx::Error;

    fn try_from(row: AccessLogRow) -> Result<Self, Self::Error> {
        let event = AccessEvent::from_code(&row.event).ok_or_else(|| {
            sqlx::Error::Decode(format!("모르는 접속 기록: {}", row.event).into())
        })?;
        Ok(AccessLogRecord {
            id: row.id,
            occurred_at: row.occurred_at,
            staff_id: row.staff_id,
            staff_name: row.staff_name,
            device_name: row.device_name,
            event,
        })
    }
}

/// 접속 기록 한 쪽과 전체 줄 수.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccessLogPage {
    pub items: Vec<AccessLogRecord>,
    pub total: i64,
}

/// 접속 기록을 최근 것부터 `page`쪽(1부터) 읽는다. 한 쪽은 `page_size`줄.
pub async fn list(
    pool: &SqlitePool,
    page: u32,
    page_size: u32,
) -> Result<AccessLogPage, sqlx::Error> {
    let offset = i64::from(page.saturating_sub(1)) * i64::from(page_size);
    let rows: Vec<AccessLogRow> = sqlx::query_as(
        "SELECT a.id, a.occurred_at, a.staff_id, s.name AS staff_name, d.name AS device_name, a.event
         FROM access_logs a
         LEFT JOIN staff s ON s.id = a.staff_id
         LEFT JOIN devices d ON d.id = a.device_id
         ORDER BY a.id DESC
         LIMIT ? OFFSET ?",
    )
    .bind(i64::from(page_size))
    .bind(offset)
    .fetch_all(pool)
    .await?;
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM access_logs")
        .fetch_one(pool)
        .await?;
    let items = rows
        .into_iter()
        .map(AccessLogRecord::try_from)
        .collect::<Result<_, _>>()?;
    Ok(AccessLogPage { items, total })
}
