//! 학기 저장, 목록, 고치기, 지우기.

use baeum_domain::{MaxApplications, NewTerm};
use sqlx::{SqliteConnection, SqlitePool};
use time::{Date, OffsetDateTime};

use super::error::SaveTermError;
use crate::infra::db::{DeleteError, timestamp_text};

/// [`TermRecord`]로 읽는 칸.
macro_rules! term_columns {
    () => {
        "id, name, starts_on, ends_on, confirmation_required, time_overlap_rule,
         same_subject_rule, max_applications,
         (SELECT COUNT(*) FROM courses c WHERE c.term_id = terms.id) AS course_count"
    };
}

/// DB에 저장된 학기 하나.
#[derive(Debug, Clone, PartialEq, Eq, sqlx::FromRow)]
pub struct TermRecord {
    pub id: i64,
    pub name: String,
    pub starts_on: Date,
    pub ends_on: Date,
    /// BR-C1: 확정 받기.
    pub confirmation_required: bool,
    /// BR-A1: 시간 겹침 금지.
    pub time_overlap_rule: bool,
    /// BR-A2: 같은 과목 중복 금지.
    pub same_subject_rule: bool,
    /// BR-A3: 최대 신청 개수. 없으면 제한 없음.
    pub max_applications: Option<u8>,
    /// 이 학기의 강좌 수. 저장하지 않고 읽을 때 센다.
    pub course_count: i64,
}

/// 학기 설정(확정 받기, 신청 규칙). `None`인 칸은 만들 때는 기본값, 고칠 때는 그대로다.
#[derive(Debug, Clone, Copy, Default)]
pub struct TermSettings {
    /// BR-C1. 기본은 끄기.
    pub confirmation_required: Option<bool>,
    /// BR-A1. 기본은 켜기.
    pub time_overlap_rule: Option<bool>,
    /// BR-A2. 기본은 켜기.
    pub same_subject_rule: Option<bool>,
    /// BR-A3. `Some(None)`이면 제한 없음으로 정한다. 기본은 제한 없음.
    pub max_applications: Option<Option<MaxApplications>>,
}

impl TermSettings {
    /// 최대 신청 개수를 정하는지와 그 값. SQL에 두 자리로 넘긴다.
    fn max_applications(self) -> (bool, Option<u8>) {
        (
            self.max_applications.is_some(),
            self.max_applications.flatten().map(MaxApplications::value),
        )
    }
}

/// 확인을 통과한 학기를 저장하고 새 `id`를 돌려준다.
pub async fn insert(
    pool: &SqlitePool,
    term: &NewTerm,
    settings: TermSettings,
    now: OffsetDateTime,
) -> Result<i64, SaveTermError> {
    let mut conn = pool.acquire().await?;
    insert_in(&mut conn, term, settings, now).await
}

/// [`insert`]를 주어진 연결에서 한다. 강좌와 한 트랜잭션에서 저장할 때 쓴다(새 학기 준비).
pub(crate) async fn insert_in(
    conn: &mut SqliteConnection,
    term: &NewTerm,
    settings: TermSettings,
    now: OffsetDateTime,
) -> Result<i64, SaveTermError> {
    let now = timestamp_text(now);
    let (_, max_applications) = settings.max_applications();
    let result = sqlx::query(
        "INSERT INTO terms
             (name, starts_on, ends_on, confirmation_required, time_overlap_rule,
              same_subject_rule, max_applications, created_at, updated_at)
         VALUES (?, ?, ?, COALESCE(?, 0), COALESCE(?, 1), COALESCE(?, 1), ?, ?, ?)",
    )
    .bind(term.name().as_str())
    .bind(term.period().starts_on())
    .bind(term.period().ends_on())
    .bind(settings.confirmation_required)
    .bind(settings.time_overlap_rule)
    .bind(settings.same_subject_rule)
    .bind(max_applications)
    .bind(&now)
    .bind(&now)
    .execute(conn)
    .await?;
    Ok(result.last_insert_rowid())
}

/// 학기를 모두 읽는다. 시작일이 늦은 학기부터 (가장 최근 학기가 맨 앞).
pub async fn list(pool: &SqlitePool) -> Result<Vec<TermRecord>, sqlx::Error> {
    sqlx::query_as(concat!(
        "SELECT ",
        term_columns!(),
        " FROM terms ORDER BY starts_on DESC, id DESC"
    ))
    .fetch_all(pool)
    .await
}

/// `id`인 학기를 읽는다. 없으면 `None`.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Option<TermRecord>, sqlx::Error> {
    sqlx::query_as(concat!(
        "SELECT ",
        term_columns!(),
        " FROM terms WHERE id = ?"
    ))
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// `id`인 학기의 칸을 모두 `term`으로 바꾸고 고친 뒤 모습을 돌려준다. 없으면 `None`.
///
/// 설정은 `None`인 칸을 그대로 둔다.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    term: &NewTerm,
    settings: TermSettings,
    now: OffsetDateTime,
) -> Result<Option<TermRecord>, SaveTermError> {
    let (set_max, max_applications) = settings.max_applications();
    let record = sqlx::query_as(concat!(
        "UPDATE terms SET name = ?, starts_on = ?, ends_on = ?,
             confirmation_required = COALESCE(?, confirmation_required),
             time_overlap_rule = COALESCE(?, time_overlap_rule),
             same_subject_rule = COALESCE(?, same_subject_rule),
             max_applications = CASE WHEN ? THEN ? ELSE max_applications END,
             updated_at = ?
         WHERE id = ?
         RETURNING ",
        term_columns!()
    ))
    .bind(term.name().as_str())
    .bind(term.period().starts_on())
    .bind(term.period().ends_on())
    .bind(settings.confirmation_required)
    .bind(settings.time_overlap_rule)
    .bind(settings.same_subject_rule)
    .bind(set_max)
    .bind(max_applications)
    .bind(timestamp_text(now))
    .bind(id)
    .fetch_optional(pool)
    .await?;
    Ok(record)
}

/// `id`인 학기를 지운다. 지웠으면 `true`, 없으면 `false`.
///
/// BR-T5: 강좌가 있는 학기는 외래 키가 막아 [`DeleteError::InUse`].
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<bool, DeleteError> {
    let result = sqlx::query("DELETE FROM terms WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(result.rows_affected() > 0)
}
