//! 기기 승인 요청과 승인한 기기 (BR-K14~K16). 증표 자체는 두지 않고 SHA-256 해시만 둔다.

use std::path::Path;

use baeum_domain::{
    APPROVAL_WINDOW, ApprovalCode, ApprovalCommitment, ApprovalExchangeError, ApprovalNonce,
    DeviceName, approval_time_left,
};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqliteConnection, SqliteExecutor, SqlitePool};
use time::{Duration, OffsetDateTime};

use super::error::{DecideError, RequestError};
use crate::infra::access_log::{self, AccessEvent};
use crate::infra::db::timestamp_text;

/// 한 번에 기다릴 수 있는 승인 요청 수. 같은 Wi-Fi의 누군가가 요청을 쏟아내도 호스트 화면이
/// 요청으로 덮이지 않게 한다.
pub const MAX_OPEN_REQUESTS: i64 = 5;

/// 승인 요청을 시작한다(BR-K18). 요청한 기기는 증표를 미리 받고, 허락되어야 쓸 수 있다.
///
/// 요청한 PC가 난수를 밝혀 번호가 정해져야 호스트 화면에 뜬다.
pub async fn start(
    pool: &SqlitePool,
    name: &DeviceName,
    exchange: Exchange,
    token_hash: &[u8; 32],
    now: OffsetDateTime,
) -> Result<i64, RequestError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    require_room(&mut tx, now).await?;
    let id = sqlx::query(
        "INSERT INTO device_requests (name, commitment, host_nonce, token_hash, requested_at)
         VALUES (?, ?, ?, ?, ?)",
    )
    .bind(name.as_str())
    .bind(exchange.commitment.to_string())
    .bind(exchange.host_nonce.to_string())
    .bind(token_hash.as_slice())
    .bind(timestamp_text(now))
    .execute(&mut *tx)
    .await?
    .last_insert_rowid();
    tx.commit().await?;
    Ok(id)
}

/// 기다리는 요청이 너무 많으면 거절한다.
///
/// 아직 번호가 정해지지 않은 요청도 센다. 중간에 낀 PC가 요청을 많이 시작해 놓고 원하는 번호가
/// 나온 것만 호스트 화면에 띄우지 못하게 한다(BR-K18).
async fn require_room(
    conn: &mut SqliteConnection,
    now: OffsetDateTime,
) -> Result<(), RequestError> {
    let open: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM device_requests WHERE status = 'pending' AND requested_at > ?",
    )
    .bind(timestamp_text(now - APPROVAL_WINDOW))
    .fetch_one(conn)
    .await?;
    if open >= MAX_OPEN_REQUESTS {
        return Err(RequestError::TooMany);
    }
    Ok(())
}

/// 승인 번호를 정하려고 먼저 주고받은 값(BR-K18).
#[derive(Clone, Copy)]
pub struct Exchange {
    /// 요청한 PC가 보낸, 난수의 봉인.
    pub commitment: ApprovalCommitment,
    /// 호스트가 낸 난수.
    pub host_nonce: ApprovalNonce,
}

/// 증표 해시가 `token_hash`인 기다리는 요청에서 먼저 주고받은 값. 없거나 5분이 지났으면 `None`.
pub async fn open_exchange(
    pool: &SqlitePool,
    token_hash: &[u8; 32],
    now: OffsetDateTime,
) -> Result<Option<Exchange>, sqlx::Error> {
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT commitment, host_nonce FROM device_requests
         WHERE token_hash = ? AND status = 'pending' AND requested_at > ?
           AND commitment IS NOT NULL AND host_nonce IS NOT NULL",
    )
    .bind(token_hash.as_slice())
    .bind(timestamp_text(now - APPROVAL_WINDOW))
    .fetch_optional(pool)
    .await?;
    row.map(|(commitment, host_nonce)| {
        Ok(Exchange {
            commitment: ApprovalCommitment::parse(&commitment)?,
            host_nonce: ApprovalNonce::parse(&host_nonce)?,
        })
    })
    .transpose()
    .map_err(|error: ApprovalExchangeError| sqlx::Error::Decode(Box::new(error)))
}

/// 증표 해시가 `token_hash`인 기다리는 요청의 승인 번호를 적는다. 이제 호스트 화면에 뜬다.
pub async fn set_code(
    pool: &SqlitePool,
    token_hash: &[u8; 32],
    code: &ApprovalCode,
) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE device_requests SET code = ? WHERE token_hash = ? AND status = 'pending'")
        .bind(code.as_str())
        .bind(token_hash.as_slice())
        .execute(pool)
        .await?;
    Ok(())
}

/// 요청한 기기가 보는 승인 요청의 상태.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RequestStatus {
    /// 관리자를 기다린다. 허락할 수 있는 시간이 `left`만큼 남았다.
    Pending { left: Duration },
    /// 허락했다. 증표를 쓸 수 있다.
    Approved,
    /// 거절했다.
    Rejected,
    /// 5분 안에 허락하지 않았다.
    Expired,
}

/// 증표 해시가 `token_hash`인 승인 요청의 상태. 없으면 `None`.
pub async fn request_status(
    pool: &SqlitePool,
    token_hash: &[u8; 32],
    now: OffsetDateTime,
) -> Result<Option<RequestStatus>, sqlx::Error> {
    let row: Option<(String, OffsetDateTime)> =
        sqlx::query_as("SELECT status, requested_at FROM device_requests WHERE token_hash = ?")
            .bind(token_hash.as_slice())
            .fetch_optional(pool)
            .await?;
    Ok(row.map(|(status, requested_at)| match status.as_str() {
        "approved" => RequestStatus::Approved,
        "rejected" => RequestStatus::Rejected,
        _ => match approval_time_left(requested_at, now) {
            Some(left) => RequestStatus::Pending { left },
            None => RequestStatus::Expired,
        },
    }))
}

/// 호스트 화면에 보여 줄, 기다리는 승인 요청.
#[derive(Debug, Clone, PartialEq, Eq, sqlx::FromRow)]
pub struct OpenRequest {
    pub id: i64,
    pub name: String,
    pub code: String,
    pub requested_at: OffsetDateTime,
}

/// 5분이 지나지 않은 기다리는 승인 요청 수. 호스트 화면의 앱 명령이 쓴다(BR-K15).
///
/// # Errors
///
/// DB를 읽지 못했다.
pub async fn open_request_count(
    pool: &SqlitePool,
    now: OffsetDateTime,
) -> Result<usize, sqlx::Error> {
    Ok(open_requests(pool, now).await?.len())
}

/// 번호가 정해졌고 5분이 지나지 않은 기다리는 요청을 먼저 온 것부터 읽는다.
pub async fn open_requests(
    pool: &SqlitePool,
    now: OffsetDateTime,
) -> Result<Vec<OpenRequest>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, name, code, requested_at FROM device_requests
         WHERE status = 'pending' AND requested_at > ? AND code IS NOT NULL
         ORDER BY id",
    )
    .bind(timestamp_text(now - APPROVAL_WINDOW))
    .fetch_all(pool)
    .await
}

/// 기다리는 요청을 허락해 기기를 만들고 접속 기록을 남긴다. 만든 기기의 id를 돌려준다.
pub async fn approve(
    pool: &SqlitePool,
    request_id: i64,
    staff_id: i64,
    now: OffsetDateTime,
) -> Result<i64, DecideError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let now_text = timestamp_text(now);
    let Some((name, token_hash)): Option<(String, Vec<u8>)> = sqlx::query_as(
        "SELECT name, token_hash FROM device_requests
         WHERE id = ? AND status = 'pending' AND requested_at > ? AND code IS NOT NULL",
    )
    .bind(request_id)
    .bind(timestamp_text(now - APPROVAL_WINDOW))
    .fetch_optional(&mut *tx)
    .await?
    else {
        return Err(DecideError::NotOpen);
    };
    let device_id = sqlx::query(
        "INSERT INTO devices (name, token_hash, approved_at, approved_by) VALUES (?, ?, ?, ?)",
    )
    .bind(&name)
    .bind(&token_hash)
    .bind(&now_text)
    .bind(staff_id)
    .execute(&mut *tx)
    .await?
    .last_insert_rowid();
    sqlx::query("UPDATE device_requests SET status = 'approved', device_id = ? WHERE id = ?")
        .bind(device_id)
        .bind(request_id)
        .execute(&mut *tx)
        .await?;
    access_log::insert_on_device(
        &mut tx,
        Some(staff_id),
        Some(device_id),
        AccessEvent::DeviceApproved,
        &now_text,
    )
    .await?;
    tx.commit().await?;
    Ok(device_id)
}

/// 기다리는 요청을 거절하고 접속 기록을 남긴다. 5분이 지난 요청도 거절할 수 있다.
pub async fn reject(
    pool: &SqlitePool,
    request_id: i64,
    staff_id: i64,
    now: OffsetDateTime,
) -> Result<(), DecideError> {
    let mut tx = pool.begin().await?;
    let changed = sqlx::query(
        "UPDATE device_requests SET status = 'rejected' WHERE id = ? AND status = 'pending'",
    )
    .bind(request_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if changed == 0 {
        return Err(DecideError::NotOpen);
    }
    access_log::insert(
        &mut tx,
        Some(staff_id),
        AccessEvent::DeviceRejected,
        &timestamp_text(now),
    )
    .await?;
    tx.commit().await?;
    Ok(())
}

/// 승인한 기기 한 줄.
#[derive(Debug, Clone, PartialEq, Eq, sqlx::FromRow)]
pub struct DeviceRecord {
    pub id: i64,
    pub name: String,
    pub approved_at: OffsetDateTime,
    /// 허락한 직원의 이름.
    pub approved_by: String,
}

/// 승인을 취소하지 않은 기기를 허락한 순서대로 읽는다.
pub async fn list(pool: &SqlitePool) -> Result<Vec<DeviceRecord>, sqlx::Error> {
    sqlx::query_as(
        "SELECT d.id, d.name, d.approved_at, s.name AS approved_by
         FROM devices d JOIN staff s ON s.id = d.approved_by
         WHERE d.revoked_at IS NULL
         ORDER BY d.id",
    )
    .fetch_all(pool)
    .await
}

/// BR-K16: 기기 승인을 취소하고 접속 기록을 남긴다. 그런 기기가 없거나 이미 취소했으면 `false`.
pub async fn revoke(
    pool: &SqlitePool,
    device_id: i64,
    staff_id: i64,
    now: OffsetDateTime,
) -> Result<bool, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let now_text = timestamp_text(now);
    let changed =
        sqlx::query("UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
            .bind(&now_text)
            .bind(device_id)
            .execute(&mut *tx)
            .await?
            .rows_affected();
    if changed == 0 {
        return Ok(false);
    }
    access_log::insert_on_device(
        &mut tx,
        Some(staff_id),
        Some(device_id),
        AccessEvent::DeviceRevoked,
        &now_text,
    )
    .await?;
    tx.commit().await?;
    Ok(true)
}

/// 승인을 취소한 기기들의 증표 해시(16진수). 백업으로 되돌리기 전에 적어 둔다(BR-K16).
///
/// id로 적지 않는다. 되돌린 DB에서는 같은 id가 다른 기기일 수 있다.
pub async fn revoked_hashes(executor: impl SqliteExecutor<'_>) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT hex(token_hash) FROM devices WHERE revoked_at IS NOT NULL")
        .fetch_all(executor)
        .await
}

/// 열려 있지 않은 DB 파일에서 [`revoked_hashes`]를 읽는다. 깨진 DB일 수 있어, 못 읽으면 비었다.
pub async fn revoked_hashes_in_file(file: &Path) -> Vec<String> {
    let result = async {
        // 고치지 않고, 잠금이나 보조 파일을 만들지 않는다 (data_bundle::read_file과 같다)
        let mut conn = SqliteConnectOptions::new()
            .filename(file)
            .read_only(true)
            .immutable(true)
            .connect()
            .await?;
        let hashes = revoked_hashes(&mut conn).await;
        let _ = conn.close().await;
        hashes
    }
    .await;
    result.unwrap_or_else(|error| {
        tracing::warn!(%error, "승인을 취소한 기기를 읽지 못했습니다");
        Vec::new()
    })
}

/// BR-K16: 되돌린 DB에서 증표 해시가 `hashes`에 있는 기기의 승인을 다시 취소한다.
///
/// 접속 기록은 남기지 않는다. 새로 취소한 것이 아니다.
pub async fn revoke_again(
    pool: &SqlitePool,
    hashes: &[String],
    now: OffsetDateTime,
) -> Result<(), sqlx::Error> {
    let now_text = timestamp_text(now);
    let mut tx = pool.begin().await?;
    for hash in hashes {
        sqlx::query(
            "UPDATE devices SET revoked_at = ? WHERE hex(token_hash) = ? AND revoked_at IS NULL",
        )
        .bind(&now_text)
        .bind(hash)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}
