//! 강사 저장, 목록, 고치기, 지우기.

use baeum_domain::{BirthYear, NewInstructor};
use sqlx::SqlitePool;
use time::OffsetDateTime;

use crate::infra::db::{DeleteError, timestamp_text};

/// DB에 저장된 강사 하나.
#[derive(Debug, Clone, PartialEq, Eq, sqlx::FromRow)]
pub struct InstructorRecord {
    pub id: i64,
    pub name: String,
    pub birth_year: Option<i32>,
}

/// 확인을 통과한 강사를 저장하고 새 `id`를 돌려준다.
pub async fn insert(
    pool: &SqlitePool,
    instructor: &NewInstructor,
    now: OffsetDateTime,
) -> Result<i64, sqlx::Error> {
    let now = timestamp_text(now);
    let result = sqlx::query(
        "INSERT INTO instructors (name, birth_year, created_at, updated_at)
         VALUES (?, ?, ?, ?)",
    )
    .bind(instructor.name().as_str())
    .bind(instructor.birth_year().map(BirthYear::value))
    .bind(&now)
    .bind(&now)
    .execute(pool)
    .await?;
    Ok(result.last_insert_rowid())
}

/// 강사를 모두 읽는다. 이름, 생년(없으면 끝), id 순서.
pub async fn list(pool: &SqlitePool) -> Result<Vec<InstructorRecord>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, name, birth_year FROM instructors
         ORDER BY name, birth_year IS NULL, birth_year, id",
    )
    .fetch_all(pool)
    .await
}

/// `id`인 강사를 읽는다. 없으면 `None`.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Option<InstructorRecord>, sqlx::Error> {
    sqlx::query_as("SELECT id, name, birth_year FROM instructors WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await
}

/// `id`인 강사의 칸을 모두 `instructor`로 바꾸고 고친 뒤 모습을 돌려준다. 없으면 `None`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    instructor: &NewInstructor,
    now: OffsetDateTime,
) -> Result<Option<InstructorRecord>, sqlx::Error> {
    sqlx::query_as(
        "UPDATE instructors SET name = ?, birth_year = ?, updated_at = ?
         WHERE id = ?
         RETURNING id, name, birth_year",
    )
    .bind(instructor.name().as_str())
    .bind(instructor.birth_year().map(BirthYear::value))
    .bind(timestamp_text(now))
    .bind(id)
    .fetch_optional(pool)
    .await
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
