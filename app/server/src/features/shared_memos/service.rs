//! 공용 메모 지우기(BR-N2).

use baeum_domain::Action;
use sqlx::SqlitePool;
use time::OffsetDateTime;

use super::error::DeleteMemoError;
use super::repository;
use crate::features::auth::middleware::CurrentStaff;

/// BR-N2: `staff`가 `author_id`가 쓴 메모를 지울 수 있는지.
///
/// 관리자는 모두 지운다. 그 밖에는 쓸 수 있는 역할이면서 자기가 쓴 메모만 지운다.
pub fn can_delete(staff: CurrentStaff, author_id: i64) -> bool {
    staff.role.can(Action::DeleteAnySharedMemo)
        || (author_id == staff.id && staff.role.can(Action::WriteSharedMemos))
}

/// `id`인 메모를 `staff`가 지운다.
///
/// 없거나 30일이 지나 보이지 않으면 [`DeleteMemoError::NotFound`]를 먼저 내고, 그 뒤에 권한을 보아
/// [`DeleteMemoError::NotAllowed`]. 읽고 확인한 뒤 쓰므로 `BEGIN IMMEDIATE`로 한다 (ADR 0005).
pub async fn delete(
    pool: &SqlitePool,
    id: i64,
    staff: CurrentStaff,
    now: OffsetDateTime,
) -> Result<(), DeleteMemoError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;

    let author_id = repository::author_of(&mut tx, id, now)
        .await?
        .ok_or(DeleteMemoError::NotFound)?;
    if !can_delete(staff, author_id) {
        return Err(DeleteMemoError::NotAllowed);
    }
    if !repository::delete(&mut tx, id).await? {
        return Err(DeleteMemoError::NotFound);
    }

    tx.commit().await?;
    Ok(())
}
