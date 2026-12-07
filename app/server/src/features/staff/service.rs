//! 직원 계정 바꾸기(BR-K4, BR-K9)와 PIN 새로 정하기(BR-K10)의 트랜잭션.

use baeum_domain::{Role, StaffProfile};
use sqlx::SqlitePool;
use time::{Date, OffsetDateTime};

use super::error::SaveStaffError;
use super::repository::{self, StaffRecord};
use crate::features::auth::repository as auth;

/// `id`인 직원의 이름·역할·유효기간·사용 중지를 바꾸고 바꾼 뒤 모습을 돌려준다. 없으면 `None`.
///
/// BR-K4: 관리자로 바꾸면 PIN도 `admin_pin_hash`로 바꾸고 로그인을 끊는다. 없으면
/// [`SaveStaffError::AdminPinRequired`]. 짧은 PIN을 쓰던 직원일 수 있는데, 해시로는 길이를 알 수 없다.
///
/// BR-K9: 바꾼 뒤 `today`에 사용 중인 관리자가 하나도 없으면 되돌리고
/// [`SaveStaffError::LastAdmin`]. 두 관리자를 동시에 막지 못하게 `BEGIN IMMEDIATE`로 한다.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    profile: &StaffProfile,
    disabled: bool,
    admin_pin_hash: Option<&str>,
    today: Date,
    now: OffsetDateTime,
) -> Result<Option<StaffRecord>, SaveStaffError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;

    let Some(role) = repository::role(&mut tx, id).await? else {
        return Ok(None);
    };
    if role != Role::Admin && profile.role() == Role::Admin {
        let pin_hash = admin_pin_hash.ok_or(SaveStaffError::AdminPinRequired)?;
        repository::set_pin(&mut tx, id, pin_hash, now).await?;
        auth::delete_sessions(&mut tx, id, None).await?;
    }
    let Some(row) = repository::update_row(&mut tx, id, profile, disabled, now).await? else {
        return Ok(None);
    };
    if !repository::has_active_admin(&mut tx, today).await? {
        // tx를 저장하지 않고 버려 바꾼 것을 되돌린다
        return Err(SaveStaffError::LastAdmin);
    }

    tx.commit().await?;
    Ok(Some(StaffRecord::try_from(row)?))
}

/// BR-K10: `id`인 직원의 PIN을 새 해시로 바꾸고 계정 잠금을 푼 뒤, 그 직원의 로그인을 끊는다.
/// 없으면 `false`.
///
/// 관리자가 자기 PIN을 바꿀 때 지금 쓰는 화면은 남도록, 증표 해시가 `keep`인 세션은 끊지 않는다.
pub async fn reset_pin(
    pool: &SqlitePool,
    id: i64,
    pin_hash: &str,
    keep: Option<&[u8; 32]>,
    now: OffsetDateTime,
) -> Result<bool, sqlx::Error> {
    let mut tx = pool.begin().await?;
    if !repository::set_pin(&mut tx, id, pin_hash, now).await? {
        return Ok(false);
    }
    auth::delete_sessions(&mut tx, id, keep).await?;
    tx.commit().await?;
    Ok(true)
}
