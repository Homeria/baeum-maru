//! 화면 확인용 더미 데이터. 개발용 `dev-seed` 기능을 켰을 때만 빌드된다.
//!
//! 실제 데이터와 섞이지 않도록 빈 폴더에만 넣는다. 모두 지어낸 데이터다.

mod applications;
mod basics;
mod members;
mod selection_results;

use std::fmt::Debug;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use time::OffsetDateTime;

use crate::infra::clock::local_date;
use crate::infra::db::{self, DbError};

/// 더미 데이터를 넣지 못했다.
#[derive(Debug, thiserror::Error)]
pub enum SeedError {
    #[error(
        "{0} 폴더가 비어 있지 않습니다. 더미 데이터는 빈 폴더에만 넣습니다 (just seed-clear로 지울 수 있음)"
    )]
    NotEmpty(PathBuf),
    #[error("폴더를 확인하지 못했습니다: {0}")]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Open(#[from] DbError),
    /// 더미 데이터가 확인을 통과하지 못했거나 저장하지 못했다. 이 파일의 데이터를 고친다.
    #[error("{what} 더미 데이터를 넣지 못했습니다: {detail}")]
    Dummy { what: &'static str, detail: String },
}

/// 다 넣은 뒤 알려 줄 것.
pub struct SeedReport {
    /// 관리자 복구 코드. 처음 설정처럼 이때만 알 수 있다.
    pub recovery_code: String,
}

/// 어떤 오류든 `what`을 붙인 [`SeedError::Dummy`]로 바꾸는 함수를 만든다. `map_err`에 넘긴다.
fn fail<E: Debug>(what: &'static str) -> impl FnOnce(E) -> SeedError {
    move |error| SeedError::Dummy {
        what,
        detail: format!("{error:?}"),
    }
}

/// `dir`에 새 DB를 만들고 더미 데이터를 넣는다.
///
/// # Errors
///
/// `dir`에 파일이 하나라도 있으면 아무것도 하지 않고 [`SeedError::NotEmpty`]를 돌려준다.
pub async fn run(dir: &Path) -> Result<SeedReport, SeedError> {
    ensure_empty(dir)?;
    let pool = db::open(dir).await?;
    let now = OffsetDateTime::now_utc();
    let today = local_date(now);
    let basics = basics::insert(&pool, today, now).await?;
    let member_ids = members::insert(&pool, today, now).await?;
    applications::insert(&pool, &basics, &member_ids, now).await?;
    selection_results::insert(&pool, &basics, now).await?;
    pool.close().await;
    Ok(SeedReport {
        recovery_code: basics.recovery_code,
    })
}

/// 폴더가 없거나 비어 있어야 통과한다.
fn ensure_empty(dir: &Path) -> Result<(), SeedError> {
    match std::fs::read_dir(dir) {
        Ok(mut entries) => match entries.next() {
            None => Ok(()),
            Some(_) => Err(SeedError::NotEmpty(dir.to_path_buf())),
        },
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
mod tests;
