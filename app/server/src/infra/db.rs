//! SQLite DB 열기와 구조 변경(마이그레이션).
//!
//! ADR 0005: SQLite + sqlx. 구조 변경은 시작할 때 자동으로 적용한다.

use std::path::{Path, PathBuf};
use std::time::Duration;

use time::{OffsetDateTime, UtcOffset};

use sqlx::migrate::Migrator;
use sqlx::{ConnectOptions, Connection, SqlitePool};

use crate::infra::backup_file::{self, name::BackupKind, name::BackupName, store::BackupError};
use crate::infra::clock;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};

/// 데이터 폴더 안의 DB 파일 이름.
const FILE_NAME: &str = "baeum-maru.db";

/// `app/server/migrations/`의 구조 변경 파일. 빌드할 때 실행 파일에 들어간다.
static MIGRATOR: Migrator = sqlx::migrate!();

/// 데이터 폴더 `dir` 안의 DB 파일.
pub fn file(dir: &Path) -> PathBuf {
    dir.join(FILE_NAME)
}

/// 이 앱이 아는 구조 변경인지. 모르는 것이 있으면 더 새 버전 앱이 만든 DB다.
pub fn is_known_migration(version: i64) -> bool {
    MIGRATOR
        .iter()
        .any(|migration| migration.version == version)
}

/// DB를 열지 못했다.
#[derive(Debug, thiserror::Error)]
pub enum DbError {
    #[error("데이터 폴더를 만들지 못했습니다: {0}")]
    CreateDir(#[source] std::io::Error),
    #[error("DB를 열지 못했습니다: {0}")]
    Open(#[from] sqlx::Error),
    #[error("DB 구조 변경을 적용하지 못했습니다: {0}")]
    Migrate(#[from] sqlx::migrate::MigrateError),
    /// ADR 0005: 구조 변경 전에 백업하지 못하면 구조 변경을 하지 않는다.
    #[error("DB 구조 변경 전에 백업하지 못해 구조 변경을 하지 않았습니다: {0}")]
    BackupBeforeMigration(#[source] BackupError),
}

/// DB에 시각을 쓰는 모양. [docs/conventions.md]: UTC, 밀리초까지, 끝에 Z
///
/// 글자끼리 크기를 비교하므로 자리 수가 늘 같아야 한다.
pub fn timestamp_text(time: OffsetDateTime) -> String {
    let time = time.to_offset(UtcOffset::UTC);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        time.year(),
        u8::from(time.month()),
        time.day(),
        time.hour(),
        time.minute(),
        time.second(),
        time.millisecond(),
    )
}

/// UNIQUE 제약을 어겨서 난 오류인지. 테이블마다 어떤 UNIQUE인지는 부르는 쪽이 안다.
pub(crate) fn is_unique_violation(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .is_some_and(|db_error| db_error.is_unique_violation())
}

/// 외래 키를 어겨서 난 오류인지. 예: 강좌가 쓰는 학기를 지우려 할 때.
///
/// 마이그레이션은 `ON DELETE NO ACTION`으로 막는다. `RESTRICT`는 다른 오류 코드를 내서 여기서 알아보지 못한다.
pub(crate) fn is_foreign_key_violation(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .is_some_and(|db_error| db_error.is_foreign_key_violation())
}

/// 테이블 CHECK가 막는 값을 만났다. DB가 망가진 것이다.
pub(crate) fn decode_error(message: &str) -> sqlx::Error {
    sqlx::Error::Decode(message.into())
}

/// 지우지 못했다.
#[derive(Debug, thiserror::Error)]
pub enum DeleteError {
    /// 다른 데이터가 쓰고 있다. 예: 강좌가 있는 학기 (BR-T5)
    #[error("다른 데이터가 쓰고 있어 지울 수 없습니다")]
    InUse,
    #[error("지우지 못했습니다: {0}")]
    Db(sqlx::Error),
}

impl From<sqlx::Error> for DeleteError {
    fn from(error: sqlx::Error) -> Self {
        if is_foreign_key_violation(&error) {
            DeleteError::InUse
        } else {
            DeleteError::Db(error)
        }
    }
}

/// 테스트용: 임시 폴더에 새 DB를 연다. 폴더는 돌려준 `TempDir`가 사라질 때 지워진다.
#[cfg(test)]
pub(crate) async fn open_temp() -> (tempfile::TempDir, SqlitePool) {
    let dir = tempfile::tempdir().unwrap();
    let pool = open(dir.path()).await.unwrap();
    (dir, pool)
}

/// `dir` 안의 DB를 열고(없으면 만들고) 구조 변경을 적용한다.
pub async fn open(dir: &Path) -> Result<SqlitePool, DbError> {
    tokio::fs::create_dir_all(dir)
        .await
        .map_err(DbError::CreateDir)?;
    let existed = tokio::fs::try_exists(dir.join(FILE_NAME))
        .await
        .map_err(DbError::CreateDir)?;

    // [ADR 0005]: 실험 01의 설정. 정전 때 마지막 저장을 잃지 않도록 synchronous는 FULL
    let options = SqliteConnectOptions::new()
        .filename(dir.join(FILE_NAME))
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Full)
        .busy_timeout(Duration::from_secs(5))
        .foreign_keys(true)
        // 지운 글을 그 자리에서 0으로 덮어쓴다(이슈 #222). 연결마다 켜는 값이라 풀의 모든 연결에 걸린다.
        // FAST가 아니라 ON: FAST는 통째로 비는 쪽(긴 글이 걸친 쪽)은 덮지 않는다
        .pragma("secure_delete", "ON");

    let pool = SqlitePoolOptions::new()
        .max_connections(8)
        .connect_with(options)
        .await?;
    if existed {
        backup_before_migration(&pool, dir, OffsetDateTime::now_utc()).await?;
    }
    MIGRATOR.run(&pool).await?;
    Ok(pool)
}

/// [`merge_wal`]이 읽는 연결을 기다리는 시간. 쓰기를 오래 막지 않도록 짧다.
const MERGE_BUSY_WAIT: Duration = Duration::from_millis(250);

/// [`merge_wal`]의 결과.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WalMerge {
    /// WAL을 모두 본 파일에 합치고 비웠다.
    Done,
    /// 읽는 중인 연결이 있어 다 하지 못했다. 다음에 다시 하면 된다.
    Busy,
}

/// WAL에 남은 옛 쪽 사본(지운 글이 든 것)을 없앤다(이슈 #222). 본 파일에 합치고 WAL 파일을 비운다.
///
/// 풀과 따로 짧은 연결을 열어 쓴다. 읽는 연결이 있으면 풀의 대기 시간(5초)이 아니라 [`MERGE_BUSY_WAIT`]만
/// 기다리고 [`WalMerge::Busy`]로 돌아온다. 합치는 동안 새 쓰기가 기다리는 시간도 그만큼으로 줄인다.
pub async fn merge_wal(dir: &Path) -> Result<WalMerge, sqlx::Error> {
    let mut conn = SqliteConnectOptions::new()
        .filename(file(dir))
        .busy_timeout(MERGE_BUSY_WAIT)
        .connect()
        .await?;
    // 돌려주는 줄: (바쁨 1이면 다 못 함, WAL 쪽 수, 합친 쪽 수)
    let row: Result<(i64, i64, i64), sqlx::Error> =
        sqlx::query_as("PRAGMA wal_checkpoint(TRUNCATE)")
            .fetch_one(&mut conn)
            .await;
    // 닫다 실패해도 합친 결과가 중요하다
    let _ = conn.close().await;
    let (busy, _, _) = row?;
    Ok(if busy == 0 {
        WalMerge::Done
    } else {
        WalMerge::Busy
    })
}

/// 아직 적용하지 않은 구조 변경이 있으면 먼저 백업한다(ADR 0005, 0011). 만든 백업 이름을 돌려준다.
async fn backup_before_migration(
    pool: &SqlitePool,
    dir: &Path,
    now: OffsetDateTime,
) -> Result<Option<BackupName>, DbError> {
    // 구조 변경 기록 테이블이 없으면(빈 파일) 모두 아직이다
    let applied: Vec<i64> =
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations WHERE success = 1")
            .fetch_all(pool)
            .await
            .unwrap_or_default();
    let pending = MIGRATOR
        .iter()
        .any(|migration| !applied.contains(&migration.version));
    if !pending {
        return Ok(None);
    }
    let name = backup_file::store::create(
        pool,
        &backup_file::dir(dir),
        BackupKind::BeforeMigration,
        clock::local_datetime(now),
    )
    .await
    .map_err(DbError::BackupBeforeMigration)?;
    tracing::info!("DB 구조 변경 전 백업");
    Ok(Some(name))
}

#[cfg(test)]
mod tests;
