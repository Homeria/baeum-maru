//! 오래된 백업 정리(ADR 0011).
//!
//! - 하루 한 번 백업: 최근 30개(하루 하나씩이니 30일치)
//! - 지금 백업, 앱 종료, 추첨·선발 마감 직전, 복원 직전: 합쳐서 최근 20개
//! - 구조 변경 직전: 지우지 않는다

use super::name::{BackupKind, BackupName};

/// 하루 한 번 백업을 남기는 개수.
const DAILY_KEEP: usize = 30;
/// 그때그때 만든 백업(지금 백업, 종료, 작업 직전)을 합쳐 남기는 개수.
const EVENT_KEEP: usize = 20;

/// 보관 개수를 넘은 백업들. 가장 오래된 것부터 지운다.
pub fn to_remove(backups: &[BackupName]) -> Vec<BackupName> {
    let mut daily: Vec<BackupName> = Vec::new();
    let mut event: Vec<BackupName> = Vec::new();
    for backup in backups {
        match backup.kind {
            BackupKind::Daily => daily.push(*backup),
            BackupKind::Manual
            | BackupKind::Exit
            | BackupKind::BeforeLottery { .. }
            | BackupKind::BeforeClose { .. }
            | BackupKind::BeforeRestore
            | BackupKind::BeforeHandover
            | BackupKind::BeforeTakeOver => event.push(*backup),
            BackupKind::BeforeMigration => {}
        }
    }
    let mut removed = oldest_beyond(daily, DAILY_KEEP);
    removed.extend(oldest_beyond(event, EVENT_KEEP));
    removed.sort();
    removed
}

/// 새것부터 `keep`개를 남기고 나머지.
fn oldest_beyond(mut backups: Vec<BackupName>, keep: usize) -> Vec<BackupName> {
    backups.sort_by(|a, b| b.cmp(a));
    backups.split_off(keep.min(backups.len()))
}

#[cfg(test)]
mod tests;
