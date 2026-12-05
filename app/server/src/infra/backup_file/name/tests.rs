use time::macros::datetime;

use super::*;

fn name(kind: BackupKind) -> BackupName {
    BackupName {
        taken_at: datetime!(2026-11-23 09:05:07),
        kind,
    }
}

#[test]
fn file_name_shows_local_time_and_kind() {
    assert_eq!(
        name(BackupKind::Daily).to_string(),
        "20261123-090507_daily.db"
    );
    assert_eq!(
        name(BackupKind::BeforeLottery { course_id: 12 }).to_string(),
        "20261123-090507_before-lottery-c12.db"
    );
}

#[test]
fn file_name_reads_back_for_every_kind() {
    let kinds = [
        BackupKind::Daily,
        BackupKind::Manual,
        BackupKind::Exit,
        BackupKind::BeforeLottery { course_id: 3 },
        BackupKind::BeforeClose { course_id: 45 },
        BackupKind::BeforeMigration,
        BackupKind::BeforeRestore,
    ];
    for kind in kinds {
        let written = name(kind);
        assert_eq!(BackupName::parse(&written.to_string()), Some(written));
    }
}

#[test]
fn other_files_are_not_backups() {
    for file in [
        "20261123-090507_daily.db.part",
        "20261123-090507_weekly.db",
        "20261123-090507_before-lottery-c.db",
        "20261123-090507_before-close-c0.db",
        "2026-11-23_daily.db",
        "baeum-maru.db",
        "메모.txt",
    ] {
        assert_eq!(BackupName::parse(file), None, "{file}");
    }
}
