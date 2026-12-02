//! 강사 저장, 목록, 고치기, 지우기.

use baeum_domain::{NewInstructor, Personal};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use crate::infra::db::{DeleteError, timestamp_text};

/// DB에 저장된 강사 하나. 휴대전화와 메모는 로그에 찍히지 않게 감싼다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstructorRecord {
    pub id: i64,
    pub name: String,
    pub phone: Personal<String>,
    pub memo: Option<Personal<String>>,
}

/// SELECT·RETURNING에서 이 순서로 칸을 읽는다.
type InstructorRow = (i64, String, String, Option<String>);

impl From<InstructorRow> for InstructorRecord {
    fn from((id, name, phone, memo): InstructorRow) -> Self {
        InstructorRecord {
            id,
            name,
            phone: Personal::new(phone),
            memo: memo.map(Personal::new),
        }
    }
}

/// 확인을 통과한 강사를 저장하고 새 `id`를 돌려준다.
pub async fn insert(
    pool: &SqlitePool,
    instructor: &NewInstructor,
    now: OffsetDateTime,
) -> Result<i64, sqlx::Error> {
    let now = timestamp_text(now);
    let result = sqlx::query(
        "INSERT INTO instructors (name, phone, memo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)",
    )
    .bind(instructor.name().as_str())
    .bind(instructor.phone().expose().as_str())
    .bind(instructor.memo().map(|memo| memo.expose().as_str()))
    .bind(&now)
    .bind(&now)
    .execute(pool)
    .await?;
    Ok(result.last_insert_rowid())
}

/// 강사를 모두 읽는다. 이름, id 순서.
pub async fn list(pool: &SqlitePool) -> Result<Vec<InstructorRecord>, sqlx::Error> {
    let rows: Vec<InstructorRow> =
        sqlx::query_as("SELECT id, name, phone, memo FROM instructors ORDER BY name, id")
            .fetch_all(pool)
            .await?;
    Ok(rows.into_iter().map(InstructorRecord::from).collect())
}

/// `id`인 강사를 읽는다. 없으면 `None`.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Option<InstructorRecord>, sqlx::Error> {
    let row: Option<InstructorRow> =
        sqlx::query_as("SELECT id, name, phone, memo FROM instructors WHERE id = ?")
            .bind(id)
            .fetch_optional(pool)
            .await?;
    Ok(row.map(InstructorRecord::from))
}

/// `id`인 강사의 칸을 모두 `instructor`로 바꾸고 고친 뒤 모습을 돌려준다. 없으면 `None`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    instructor: &NewInstructor,
    now: OffsetDateTime,
) -> Result<Option<InstructorRecord>, sqlx::Error> {
    let row: Option<InstructorRow> = sqlx::query_as(
        "UPDATE instructors SET name = ?, phone = ?, memo = ?, updated_at = ?
         WHERE id = ?
         RETURNING id, name, phone, memo",
    )
    .bind(instructor.name().as_str())
    .bind(instructor.phone().expose().as_str())
    .bind(instructor.memo().map(|memo| memo.expose().as_str()))
    .bind(timestamp_text(now))
    .bind(id)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(InstructorRecord::from))
}

/// `id`인 강사를 지운다. 지웠으면 `true`, 없으면 `false`.
///
/// BR-I2: 강좌가 쓰는 강사는 외래 키가 막아 [`DeleteError::InUse`].
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<bool, DeleteError> {
    let result = sqlx::query("DELETE FROM instructors WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(result.rows_affected() > 0)
}
