//! 켤 때 DB 상태 가리기(ADR 0011 DB 손상 시 복원).
//!
//! DB가 깨졌으면 서버를 띄우지 않고 복원 화면을 보여 준다. 더 새 버전 앱의 DB나 데이터 폴더
//! 문제는 복원해도 소용없어서 따로 가린다.

use std::path::Path;

use sqlx::SqlitePool;
use sqlx::migrate::MigrateError;

use crate::infra::db::{self, DbError};

/// DB를 쓸 수 없는 까닭. 화면이 무엇을 보여 줄지 정한다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DbProblem {
    /// 열지 못했거나, 구조 변경을 적용하지 못했거나, 빠른 검사가 정상이 아니다. 복원 화면을 띄운다.
    Broken,
    /// 이 앱이 모르는 구조 변경이 이미 적용된 DB다. 복원하면 최근 데이터를 잃으니 업데이트만 안내한다.
    NewerVersion,
    /// 데이터 폴더를 만들거나 읽지 못했다. 복원해도 소용없다.
    Unavailable,
}

/// DB를 열고 구조 변경을 적용한 뒤 빠른 검사까지 한다. 쓸 수 없으면 그 까닭을 돌려준다.
pub async fn open_checked(data_dir: &Path) -> Result<SqlitePool, DbProblem> {
    let pool = db::open(data_dir).await.map_err(|error| {
        let problem = classify(&error);
        // 경로는 담지 않는다. DbError 문장에도 경로가 없다
        tracing::error!(%error, ?problem, "DB를 열지 못했습니다");
        problem
    })?;
    match quick_check(&pool).await {
        Ok(()) => Ok(pool),
        Err(reason) => {
            tracing::error!(%reason, "DB 빠른 검사에서 문제를 찾았습니다");
            pool.close().await;
            Err(DbProblem::Broken)
        }
    }
}

fn classify(error: &DbError) -> DbProblem {
    match error {
        DbError::CreateDir(_) => DbProblem::Unavailable,
        DbError::Migrate(MigrateError::VersionMissing(_)) => DbProblem::NewerVersion,
        DbError::Open(_) | DbError::Migrate(_) | DbError::BackupBeforeMigration(_) => {
            DbProblem::Broken
        }
    }
}

/// SQLite 빠른 검사. 정상이면 `Ok`, 아니면 첫 줄. 회원 정보가 아니라 쪽(page) 번호 같은 것만 나온다.
async fn quick_check(pool: &SqlitePool) -> Result<(), String> {
    let first: String = sqlx::query_scalar("PRAGMA quick_check")
        .fetch_one(pool)
        .await
        .map_err(|error| error.to_string())?;
    if first == "ok" { Ok(()) } else { Err(first) }
}

#[cfg(test)]
mod tests;
