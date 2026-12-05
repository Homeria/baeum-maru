use time::Duration;
use time::macros::datetime;

use super::*;

/// 같은 종류 백업 `count`개. 하루씩 차이 난다.
fn days(kind: BackupKind, count: i64) -> Vec<BackupName> {
    (0..count)
        .map(|day| BackupName {
            taken_at: datetime!(2026-01-01 09:00) + Duration::days(day),
            kind,
        })
        .collect()
}

#[test]
fn keeps_newest_30_daily_backups() {
    let daily = days(BackupKind::Daily, 33);

    let removed = to_remove(&daily);

    assert_eq!(removed, daily[..3]);
}

#[test]
fn event_backups_share_20_places() {
    let mut backups = days(BackupKind::Exit, 15);
    backups.extend(days(BackupKind::BeforeLottery { course_id: 1 }, 4));
    backups.extend(days(BackupKind::Manual, 2));
    backups.extend(days(BackupKind::BeforeRestore, 1));

    let removed = to_remove(&backups);

    // 22개 중 가장 오래된 2개. 같은 날이면 종류 순서로 앞선 종료 백업이 먼저다
    assert_eq!(removed.len(), 2);
    assert_eq!(removed[0].taken_at, datetime!(2026-01-01 09:00));
    assert_eq!(removed[1].taken_at, datetime!(2026-01-01 09:00));
}

#[test]
fn migration_backups_are_never_removed_and_do_not_take_places() {
    let mut backups = days(BackupKind::BeforeMigration, 50);
    backups.extend(days(BackupKind::Daily, 30));

    assert!(to_remove(&backups).is_empty());
}
