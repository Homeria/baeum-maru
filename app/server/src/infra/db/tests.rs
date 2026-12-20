use crate::test_support::data::{
    NOW, insert_application, insert_course, insert_deletion, insert_lottery_run, insert_member,
    insert_priority_reason, insert_room, insert_roster_export, insert_schedule,
    insert_selection_change, insert_staff, insert_subject, insert_term,
};
use time::macros::datetime;

use super::*;

#[test]
fn timestamp_text_always_has_same_shape() {
    // 글자끼리 비교하므로 밀리초 세 자리와 Z가 늘 붙어야 한다
    assert_eq!(
        timestamp_text(datetime!(2026-11-15 01:02:03 UTC)),
        "2026-11-15T01:02:03.000Z"
    );
    assert_eq!(
        timestamp_text(datetime!(2026-11-15 01:02:03.25 UTC)),
        "2026-11-15T01:02:03.250Z"
    );
    // 다른 시간대 시각도 UTC로 바꿔 쓴다
    assert_eq!(
        timestamp_text(datetime!(2026-11-15 09:00 +09:00)),
        "2026-11-15T00:00:00.000Z"
    );
}

#[tokio::test]
async fn reads_back_written_timestamp() {
    let (_dir, pool) = open_temp().await;
    let written = datetime!(2026-11-15 01:02:03.456 UTC);

    let read: OffsetDateTime = sqlx::query_scalar("SELECT ?")
        .bind(timestamp_text(written))
        .fetch_one(&pool)
        .await
        .unwrap();

    assert_eq!(read, written);
}

async fn text(pool: &SqlitePool, sql: &'static str) -> String {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

#[tokio::test]
async fn creates_db_file_in_new_folder() {
    let root = tempfile::tempdir().unwrap();
    let dir = root.path().join("data");

    open(&dir).await.unwrap();

    assert!(dir.join(FILE_NAME).is_file());
}

#[tokio::test]
async fn applies_settings() {
    let (_dir, pool) = open_temp().await;

    let journal_mode = "SELECT journal_mode FROM pragma_journal_mode";
    assert_eq!(text(&pool, journal_mode).await, "wal");
    // 2 = FULL
    let synchronous = "SELECT CAST(synchronous AS TEXT) FROM pragma_synchronous";
    assert_eq!(text(&pool, synchronous).await, "2");
    let foreign_keys = "SELECT CAST(foreign_keys AS TEXT) FROM pragma_foreign_keys";
    assert_eq!(text(&pool, foreign_keys).await, "1");
    let busy_timeout = "SELECT CAST(timeout AS TEXT) FROM pragma_busy_timeout";
    assert_eq!(text(&pool, busy_timeout).await, "5000");
}

#[tokio::test]
async fn opens_existing_db_again() {
    let dir = tempfile::tempdir().unwrap();
    open(dir.path()).await.unwrap().close().await;

    open(dir.path()).await.unwrap();

    // 적용할 구조 변경이 없으면 백업하지 않는다. 새 DB도 마찬가지
    let backups = backup_file::store::list(&backup_file::dir(dir.path()))
        .await
        .unwrap();
    assert!(backups.is_empty());
}

#[tokio::test]
async fn backs_up_before_pending_migration() {
    let (dir, pool) = open_temp().await;
    // 마지막 구조 변경을 아직 적용하지 않은 옛 DB처럼 만든다
    sqlx::query(
        "DELETE FROM _sqlx_migrations WHERE version = (SELECT MAX(version) FROM _sqlx_migrations)",
    )
    .execute(&pool)
    .await
    .unwrap();

    let name = backup_before_migration(&pool, dir.path(), datetime!(2026-11-23 01:00 UTC))
        .await
        .unwrap();

    assert_eq!(
        name.map(|name| name.kind),
        Some(BackupKind::BeforeMigration)
    );
    let backups = backup_file::store::list(&backup_file::dir(dir.path()))
        .await
        .unwrap();
    assert_eq!(backups.len(), 1);
}

#[tokio::test]
async fn br_m2_rejects_duplicate_member_no() {
    let (_dir, pool) = open_temp().await;

    insert_member(&pool, "00001").await.unwrap();
    let duplicate = insert_member(&pool, "00001").await.unwrap_err();

    let is_unique_violation = duplicate
        .as_database_error()
        .is_some_and(|error| error.is_unique_violation());
    assert!(is_unique_violation, "{duplicate}");
}

#[tokio::test]
async fn br_m2_allows_different_member_no() {
    let (_dir, pool) = open_temp().await;

    insert_member(&pool, "00001").await.unwrap();
    insert_member(&pool, "00002").await.unwrap();
}

#[tokio::test]
async fn members_reject_unknown_gender() {
    let (_dir, pool) = open_temp().await;

    let result = sqlx::query(
        "INSERT INTO members (member_no, name, phone_number, gender, created_at, updated_at)
         VALUES ('00001', '회원1', '01000000001', 'other', '2026-11-15T00:00:00.000Z', '2026-11-15T00:00:00.000Z')",
    )
    .execute(&pool)
    .await;

    assert!(result.is_err());
}

#[tokio::test]
async fn br_r1_rejects_same_name_in_same_building() {
    let (_dir, pool) = open_temp().await;

    insert_room(&pool, Some("본관"), Some(3), "다목적실")
        .await
        .unwrap();
    // 층이 달라도 겹친 것으로 봄
    let duplicate = insert_room(&pool, Some("본관"), Some(2), "다목적실")
        .await
        .unwrap_err();

    let is_unique_violation = duplicate
        .as_database_error()
        .is_some_and(|error| error.is_unique_violation());
    assert!(is_unique_violation, "{duplicate}");
}

#[tokio::test]
async fn br_r1_allows_same_name_in_other_building() {
    let (_dir, pool) = open_temp().await;

    insert_room(&pool, Some("본관"), None, "다목적실")
        .await
        .unwrap();
    insert_room(&pool, Some("별관"), None, "다목적실")
        .await
        .unwrap();
}

#[tokio::test]
async fn br_r1_rooms_require_building() {
    let (_dir, pool) = open_temp().await;

    assert!(insert_room(&pool, None, None, "다목적실").await.is_err());
}

#[tokio::test]
async fn rooms_accept_floors_from_basement_2_to_5() {
    let (_dir, pool) = open_temp().await;

    for (i, floor) in [None, Some(-2), Some(-1), Some(1), Some(5)]
        .into_iter()
        .enumerate()
    {
        let name = format!("강의실{i}");
        insert_room(&pool, Some("본관"), floor, &name)
            .await
            .unwrap();
    }
}

#[tokio::test]
async fn rooms_reject_floor_zero_and_out_of_range() {
    let (_dir, pool) = open_temp().await;

    for floor in [0, -3, 6] {
        let result = insert_room(&pool, Some("본관"), Some(floor), "다목적실").await;
        assert!(result.is_err(), "{floor}");
    }
}

#[tokio::test]
async fn br_j1_rejects_same_name_key() {
    let (_dir, pool) = open_temp().await;

    insert_subject(&pool, "한글교실", "한글교실", None)
        .await
        .unwrap();
    // 분류가 달라도 겹친 것으로 봄
    let duplicate = insert_subject(&pool, "한글 교실", "한글교실", Some("평생교육"))
        .await
        .unwrap_err();

    assert!(is_unique_violation(&duplicate), "{duplicate}");
}

#[tokio::test]
async fn br_j1_allows_different_names() {
    let (_dir, pool) = open_temp().await;

    insert_subject(&pool, "스마트폰", "스마트폰", None)
        .await
        .unwrap();
    insert_subject(&pool, "스마트폰 활용", "스마트폰활용", None)
        .await
        .unwrap();
}

#[tokio::test]
async fn subjects_keep_no_category_as_null_not_empty_text() {
    let (_dir, pool) = open_temp().await;

    insert_subject(&pool, "요가", "요가", None).await.unwrap();
    assert!(
        insert_subject(&pool, "댄스", "댄스", Some(""))
            .await
            .is_err()
    );
}

#[tokio::test]
async fn subjects_reject_empty_name_key() {
    let (_dir, pool) = open_temp().await;

    assert!(insert_subject(&pool, " ", "", None).await.is_err());
}

/// 학기 하나, 과목 하나를 넣어 둔 DB. (폴더, DB, 학기 id, 과목 id)
async fn with_term_and_subject() -> (tempfile::TempDir, SqlitePool, i64, i64) {
    let (dir, pool) = open_temp().await;
    let term_id = insert_term(&pool, "2027년 1학기", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let subject_id = insert_subject(&pool, "요가", "요가", None).await.unwrap();
    (dir, pool, term_id, subject_id)
}

#[tokio::test]
async fn br_t1_rejects_same_term_name() {
    let (_dir, pool) = open_temp().await;
    insert_term(&pool, "2027년 1학기", "2027-03-02", "2027-06-30")
        .await
        .unwrap();

    let duplicate = insert_term(&pool, "2027년 1학기", "2027-09-01", "2027-12-31")
        .await
        .unwrap_err();

    assert!(is_unique_violation(&duplicate), "{duplicate}");
}

#[tokio::test]
async fn br_t2_rejects_end_before_start_and_allows_one_day() {
    let (_dir, pool) = open_temp().await;

    assert!(
        insert_term(&pool, "거꾸로", "2027-06-30", "2027-03-02")
            .await
            .is_err()
    );
    insert_term(&pool, "하루", "2027-03-02", "2027-03-02")
        .await
        .unwrap();
}

#[tokio::test]
async fn br_t3_rejects_same_course_in_same_term() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    insert_course(&pool, term_id, subject_id, Some("초급"), Some("1반"))
        .await
        .unwrap();

    let duplicate = insert_course(&pool, term_id, subject_id, Some("초급"), Some("1반"))
        .await
        .unwrap_err();

    assert!(is_unique_violation(&duplicate), "{duplicate}");
}

#[tokio::test]
async fn br_t3_treats_empty_level_and_section_as_one_value() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();

    let duplicate = insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap_err();

    assert!(is_unique_violation(&duplicate), "{duplicate}");
}

#[tokio::test]
async fn br_t3_allows_other_section_or_other_term() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    let next_term = insert_term(&pool, "2027년 2학기", "2027-09-01", "2027-12-31")
        .await
        .unwrap();

    insert_course(&pool, term_id, subject_id, Some("초급"), Some("1반"))
        .await
        .unwrap();
    insert_course(&pool, term_id, subject_id, Some("초급"), Some("2반"))
        .await
        .unwrap();
    insert_course(&pool, next_term, subject_id, Some("초급"), Some("1반"))
        .await
        .unwrap();
}

#[tokio::test]
async fn courses_reject_capacity_out_of_range() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;

    for capacity in [0, 201] {
        let result = sqlx::query(
            "INSERT INTO courses (term_id, subject_id, capacity, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(term_id)
        .bind(subject_id)
        .bind(capacity)
        .bind(NOW)
        .bind(NOW)
        .execute(&pool)
        .await;
        assert!(result.is_err(), "{capacity}");
    }
}

#[tokio::test]
async fn courses_need_existing_term_and_subject() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;

    let no_term = insert_course(&pool, 999, subject_id, None, None)
        .await
        .unwrap_err();
    let no_subject = insert_course(&pool, term_id, 999, None, None)
        .await
        .unwrap_err();

    assert!(is_foreign_key_violation(&no_term), "{no_term}");
    assert!(is_foreign_key_violation(&no_subject), "{no_subject}");
}

#[tokio::test]
async fn br_t4_schedule_end_must_be_after_start() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    let course_id = insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();

    insert_schedule(&pool, course_id, 1, 600, 660, None)
        .await
        .unwrap();
    assert!(
        insert_schedule(&pool, course_id, 1, 660, 660, None)
            .await
            .is_err()
    );
    assert!(
        insert_schedule(&pool, course_id, 8, 600, 660, None)
            .await
            .is_err()
    );
    assert!(
        insert_schedule(&pool, course_id, 1, 600, 1440, None)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn br_t5_rejects_deleting_term_with_course() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();

    let error = sqlx::query("DELETE FROM terms WHERE id = ?")
        .bind(term_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(is_foreign_key_violation(&error), "{error}");
}

#[tokio::test]
async fn br_j2_rejects_deleting_subject_used_by_course() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();

    let error = sqlx::query("DELETE FROM subjects WHERE id = ?")
        .bind(subject_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(is_foreign_key_violation(&error), "{error}");
}

#[tokio::test]
async fn br_r2_rejects_deleting_room_used_by_schedule() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    let room_id = insert_room(&pool, Some("본관"), None, "다목적실")
        .await
        .unwrap();
    let course_id = insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();
    insert_schedule(&pool, course_id, 1, 600, 660, Some(room_id))
        .await
        .unwrap();

    let error = sqlx::query("DELETE FROM rooms WHERE id = ?")
        .bind(room_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(is_foreign_key_violation(&error), "{error}");
}

#[tokio::test]
async fn deleting_course_removes_its_schedules() {
    let (_dir, pool, term_id, subject_id) = with_term_and_subject().await;
    let course_id = insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();
    insert_schedule(&pool, course_id, 1, 600, 660, None)
        .await
        .unwrap();

    sqlx::query("DELETE FROM courses WHERE id = ?")
        .bind(course_id)
        .execute(&pool)
        .await
        .unwrap();

    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM course_schedules")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[tokio::test]
async fn br_k2_rejects_same_staff_name_key() {
    let (_dir, pool) = open_temp().await;
    insert_staff(&pool, "직원1", "staff", None).await.unwrap();

    let result = insert_staff(&pool, "직원1", "admin", None).await;

    assert!(result.is_err());
}

#[tokio::test]
async fn rejects_unknown_role() {
    let (_dir, pool) = open_temp().await;

    let result = insert_staff(&pool, "직원1", "boss", None).await;

    assert!(result.is_err());
}

#[tokio::test]
async fn br_k5_temp_staff_needs_valid_until() {
    let (_dir, pool) = open_temp().await;

    assert!(
        insert_staff(&pool, "직원1", "temp_staff", None)
            .await
            .is_err()
    );
    insert_staff(&pool, "직원1", "temp_staff", Some("2027-03-31"))
        .await
        .unwrap();
}

#[tokio::test]
async fn br_k13_access_logs_cannot_be_changed_or_deleted() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    sqlx::query("INSERT INTO access_logs (occurred_at, staff_id, event) VALUES (?, ?, 'login')")
        .bind(NOW)
        .bind(staff_id)
        .execute(&pool)
        .await
        .unwrap();

    let update = sqlx::query("UPDATE access_logs SET event = 'logout'")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM access_logs").execute(&pool).await;

    assert!(update.is_err());
    assert!(delete.is_err());
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM access_logs")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 1);
}

#[tokio::test]
async fn rejects_unknown_access_event() {
    let (_dir, pool) = open_temp().await;

    let result = sqlx::query("INSERT INTO access_logs (occurred_at, event) VALUES (?, 'hack')")
        .bind(NOW)
        .execute(&pool)
        .await;

    assert!(result.is_err());
}

#[tokio::test]
async fn keeps_only_one_recovery_code() {
    let (_dir, pool) = open_temp().await;
    let insert = |id: i64| {
        sqlx::query("INSERT INTO recovery_code (id, code_hash, created_at) VALUES (?, 'hash', ?)")
            .bind(id)
            .bind(NOW)
            .execute(&pool)
    };

    insert(1).await.unwrap();

    assert!(insert(1).await.is_err());
    assert!(insert(2).await.is_err());
}

#[tokio::test]
async fn session_token_hash_is_32_unique_bytes() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    let insert = |hash: Vec<u8>| {
        sqlx::query(
            "INSERT INTO sessions (staff_id, token_hash, started_at, last_seen_at)
             VALUES (?, ?, ?, ?)",
        )
        .bind(staff_id)
        .bind(hash)
        .bind(NOW)
        .bind(NOW)
        .execute(&pool)
    };

    insert(vec![7; 32]).await.unwrap();

    assert!(insert(vec![7; 32]).await.is_err());
    assert!(insert(vec![8; 16]).await.is_err());
}

/// 회원, 강좌, 직원 하나씩. (폴더, DB, 회원 id, 강좌 id, 직원 id)
async fn with_member_course_staff() -> (tempfile::TempDir, SqlitePool, i64, i64, i64) {
    let (dir, pool, term_id, subject_id) = with_term_and_subject().await;
    let member_id = insert_member(&pool, "00001").await.unwrap();
    let course_id = insert_course(&pool, term_id, subject_id, None, None)
        .await
        .unwrap();
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    (dir, pool, member_id, course_id, staff_id)
}

#[tokio::test]
async fn br_a4_rejects_second_valid_application() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    insert_application(&pool, member_id, course_id, "submitted", staff_id)
        .await
        .unwrap();

    let error = insert_application(&pool, member_id, course_id, "submitted", staff_id)
        .await
        .unwrap_err();

    assert!(is_unique_violation(&error), "{error}");
}

#[tokio::test]
async fn br_a4_allows_again_after_withdrawn_or_rejected() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    for status in ["withdrawn", "rejected", "submitted"] {
        insert_application(&pool, member_id, course_id, status, staff_id)
            .await
            .unwrap();
    }
}

#[tokio::test]
async fn applications_reject_unknown_status() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;

    let result = insert_application(&pool, member_id, course_id, "paid", staff_id).await;

    assert!(result.is_err());
}

#[tokio::test]
async fn br_a7_rule_overrides_take_only_overridable_rules_with_reason() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "submitted", staff_id)
        .await
        .unwrap();
    let insert = |rule: &'static str, reason: &'static str| {
        sqlx::query(
            "INSERT INTO rule_overrides (application_id, rule, reason, staff_id, created_at)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(application_id)
        .bind(rule)
        .bind(reason)
        .bind(staff_id)
        .bind(NOW)
        .execute(&pool)
    };

    assert!(insert("no_duplicate", "사유").await.is_err());
    assert!(insert("no_time_overlap", "").await.is_err());
    insert("no_time_overlap", "강사 허락").await.unwrap();
    insert("no_same_subject", "강사 허락").await.unwrap();
}

#[tokio::test]
async fn deleting_application_removes_its_overrides() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "submitted", staff_id)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO rule_overrides (application_id, rule, reason, staff_id, created_at)
         VALUES (?, 'no_time_overlap', '강사 허락', ?, ?)",
    )
    .bind(application_id)
    .bind(staff_id)
    .bind(NOW)
    .execute(&pool)
    .await
    .unwrap();

    sqlx::query("DELETE FROM applications WHERE id = ?")
        .bind(application_id)
        .execute(&pool)
        .await
        .unwrap();

    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM rule_overrides")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[tokio::test]
async fn br_d3_deletion_records_cannot_be_changed_or_deleted() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    insert_deletion(&pool, member_id, course_id, staff_id)
        .await
        .unwrap();

    let update = sqlx::query("UPDATE application_deletions SET reason = '고침'")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM application_deletions")
        .execute(&pool)
        .await;

    assert!(update.is_err());
    assert!(delete.is_err());
}

#[tokio::test]
async fn br_m5_and_br_t6_reject_deleting_member_and_course_with_application() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    insert_application(&pool, member_id, course_id, "submitted", staff_id)
        .await
        .unwrap();

    let member = sqlx::query("DELETE FROM members WHERE id = ?")
        .bind(member_id)
        .execute(&pool)
        .await
        .unwrap_err();
    let course = sqlx::query("DELETE FROM courses WHERE id = ?")
        .bind(course_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(is_foreign_key_violation(&member), "{member}");
    assert!(is_foreign_key_violation(&course), "{course}");
}

#[tokio::test]
async fn br_m5_and_br_t6_reject_deleting_member_and_course_with_deletion_record() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    insert_deletion(&pool, member_id, course_id, staff_id)
        .await
        .unwrap();

    let member = sqlx::query("DELETE FROM members WHERE id = ?")
        .bind(member_id)
        .execute(&pool)
        .await
        .unwrap_err();
    let course = sqlx::query("DELETE FROM courses WHERE id = ?")
        .bind(course_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(is_foreign_key_violation(&member), "{member}");
    assert!(is_foreign_key_violation(&course), "{course}");
}

#[tokio::test]
async fn br_l1_seed_must_be_16_lowercase_hex_digits() {
    let (_dir, pool, _member_id, course_id, staff_id) = with_member_course_staff().await;
    let insert = |seed: &'static str| {
        sqlx::query(
            "INSERT INTO lottery_runs (course_id, run_by, run_at, seed, version, capacity)
             VALUES (?, ?, ?, ?, 1, 20)",
        )
        .bind(course_id)
        .bind(staff_id)
        .bind(NOW)
        .bind(seed)
        .execute(&pool)
    };

    assert!(insert("0123456789ABCDEF").await.is_err());
    assert!(insert("0123456789abcde").await.is_err());
    assert!(insert("0123456789abcdeg").await.is_err());
    insert("0123456789abcdef").await.unwrap();
}

#[tokio::test]
async fn br_l4_only_one_active_lottery_run_per_course() {
    let (_dir, pool, _member_id, course_id, staff_id) = with_member_course_staff().await;
    let first = insert_lottery_run(&pool, course_id, staff_id)
        .await
        .unwrap();

    let error = insert_lottery_run(&pool, course_id, staff_id)
        .await
        .unwrap_err();
    assert!(is_unique_violation(&error), "{error}");

    sqlx::query("UPDATE lottery_runs SET cancelled_by = ?, cancelled_at = ? WHERE id = ?")
        .bind(staff_id)
        .bind(NOW)
        .bind(first)
        .execute(&pool)
        .await
        .unwrap();
    insert_lottery_run(&pool, course_id, staff_id)
        .await
        .unwrap();
}

#[tokio::test]
async fn br_l4_lottery_run_can_only_be_cancelled_once() {
    let (_dir, pool, _member_id, course_id, staff_id) = with_member_course_staff().await;
    let run_id = insert_lottery_run(&pool, course_id, staff_id)
        .await
        .unwrap();
    let run = |sql: &'static str| sqlx::query(sql).bind(run_id).execute(&pool);

    assert!(
        run("UPDATE lottery_runs SET seed = 'ffffffffffffffff' WHERE id = ?")
            .await
            .is_err()
    );
    assert!(
        run("UPDATE lottery_runs SET cancelled_at = run_at WHERE id = ?")
            .await
            .is_err()
    );
    assert!(run("DELETE FROM lottery_runs WHERE id = ?").await.is_err());

    sqlx::query(
        "UPDATE lottery_runs SET cancelled_by = run_by, cancelled_at = run_at WHERE id = ?",
    )
    .bind(run_id)
    .execute(&pool)
    .await
    .unwrap();
    assert!(
        run("UPDATE lottery_runs SET cancelled_at = 'x' WHERE id = ?")
            .await
            .is_err()
    );
}

#[tokio::test]
async fn br_l1_lottery_entries_keep_order_and_cannot_change() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "selected", staff_id)
        .await
        .unwrap();
    let run_id = insert_lottery_run(&pool, course_id, staff_id)
        .await
        .unwrap();
    let insert = |position: i64| {
        sqlx::query(
            "INSERT INTO lottery_entries (lottery_run_id, application_id, position)
             VALUES (?, ?, ?)",
        )
        .bind(run_id)
        .bind(application_id)
        .bind(position)
        .execute(&pool)
    };

    assert!(insert(0).await.is_err());
    insert(1).await.unwrap();
    // 같은 신청을 두 번 넣을 수 없음
    assert!(insert(2).await.is_err());

    let update = sqlx::query("UPDATE lottery_entries SET position = 2")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM lottery_entries")
        .execute(&pool)
        .await;
    let application = sqlx::query("DELETE FROM applications WHERE id = ?")
        .bind(application_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(update.is_err());
    assert!(delete.is_err());
    assert!(is_foreign_key_violation(&application), "{application}");
}

#[tokio::test]
async fn br_l5_selection_closure_is_once_and_permanent() {
    let (_dir, pool, _member_id, course_id, staff_id) = with_member_course_staff().await;
    let close = || {
        sqlx::query(
            "INSERT INTO selection_closures (course_id, closed_by, closed_at) VALUES (?, ?, ?)",
        )
        .bind(course_id)
        .bind(staff_id)
        .bind(NOW)
        .execute(&pool)
    };

    close().await.unwrap();
    assert!(close().await.is_err());

    let update = sqlx::query("UPDATE selection_closures SET closed_at = 'x'")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM selection_closures")
        .execute(&pool)
        .await;
    assert!(update.is_err());
    assert!(delete.is_err());
}

#[tokio::test]
async fn br_s10_priority_reason_names_and_methods() {
    let (_dir, pool) = open_temp().await;
    insert_priority_reason(&pool, "지난 학기 반장")
        .await
        .unwrap();

    let same_key = insert_priority_reason(&pool, "지난학기 반장")
        .await
        .unwrap_err();
    let unknown_method = sqlx::query(
        "INSERT INTO priority_reasons (name, name_key, method, created_at, updated_at)
         VALUES ('장애인', '장애인', 'quota', ?, ?)",
    )
    .bind(NOW)
    .bind(NOW)
    .execute(&pool)
    .await;

    assert!(is_unique_violation(&same_key), "{same_key}");
    assert!(unknown_method.is_err());
}

#[tokio::test]
async fn br_s12_application_takes_several_reasons_and_drops_them_when_deleted() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "submitted", staff_id)
        .await
        .unwrap();
    let leader = insert_priority_reason(&pool, "반장").await.unwrap();
    let disability = insert_priority_reason(&pool, "장애인 우대").await.unwrap();
    let attach = |reason_id: i64| {
        sqlx::query("INSERT INTO application_priorities (application_id, reason_id) VALUES (?, ?)")
            .bind(application_id)
            .bind(reason_id)
            .execute(&pool)
    };

    attach(leader).await.unwrap();
    attach(disability).await.unwrap();
    assert!(attach(leader).await.is_err());

    sqlx::query("DELETE FROM applications WHERE id = ?")
        .bind(application_id)
        .execute(&pool)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM application_priorities")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[tokio::test]
async fn br_s10_and_br_s14_reason_with_change_record_cannot_be_deleted() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let reason_id = insert_priority_reason(&pool, "반장").await.unwrap();
    let unused_id = insert_priority_reason(&pool, "국가유공자").await.unwrap();
    // 지워진 신청을 가리켜도 된다 (외래 키 없음)
    sqlx::query(
        "INSERT INTO priority_changes
             (application_id, member_id, course_id, reason_id, change, changed_by, changed_at)
         VALUES (999, ?, ?, ?, 'added', ?, ?)",
    )
    .bind(member_id)
    .bind(course_id)
    .bind(reason_id)
    .bind(staff_id)
    .bind(NOW)
    .execute(&pool)
    .await
    .unwrap();
    let delete_reason = |id: i64| {
        sqlx::query("DELETE FROM priority_reasons WHERE id = ?")
            .bind(id)
            .execute(&pool)
    };

    let used = delete_reason(reason_id).await.unwrap_err();
    let update = sqlx::query("UPDATE priority_changes SET change = 'removed'")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM priority_changes")
        .execute(&pool)
        .await;

    assert!(is_foreign_key_violation(&used), "{used}");
    assert!(update.is_err());
    assert!(delete.is_err());
    delete_reason(unused_id).await.unwrap();
}

#[tokio::test]
async fn br_s4_guaranteed_entries_cannot_change() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "selected", staff_id)
        .await
        .unwrap();
    let run_id = insert_lottery_run(&pool, course_id, staff_id)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO lottery_guaranteed_entries (lottery_run_id, application_id) VALUES (?, ?)",
    )
    .bind(run_id)
    .bind(application_id)
    .execute(&pool)
    .await
    .unwrap();

    let update = sqlx::query("UPDATE lottery_guaranteed_entries SET application_id = 0")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM lottery_guaranteed_entries")
        .execute(&pool)
        .await;
    let application = sqlx::query("DELETE FROM applications WHERE id = ?")
        .bind(application_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(update.is_err());
    assert!(delete.is_err());
    assert!(is_foreign_key_violation(&application), "{application}");
}

#[tokio::test]
async fn br_w7_selection_changes_cannot_change_and_keep_application() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "withdrawn", staff_id)
        .await
        .unwrap();
    insert_selection_change(
        &pool,
        application_id,
        "withdrawn",
        "selected",
        "withdrawn",
        None,
        staff_id,
    )
    .await
    .unwrap();

    let update = sqlx::query("UPDATE selection_changes SET reason = '고침'")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM selection_changes")
        .execute(&pool)
        .await;
    let application = sqlx::query("DELETE FROM applications WHERE id = ?")
        .bind(application_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(update.is_err());
    assert!(delete.is_err());
    assert!(is_foreign_key_violation(&application), "{application}");
}

#[tokio::test]
async fn br_p11_roster_exports_cannot_change_and_keep_term() {
    let (_dir, pool, term_id, _subject_id) = with_term_and_subject().await;
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    insert_roster_export(&pool, term_id, "raw", "circle", staff_id)
        .await
        .unwrap();

    let update = sqlx::query("UPDATE roster_exports SET mask_char = 'x'")
        .execute(&pool)
        .await;
    let delete = sqlx::query("DELETE FROM roster_exports")
        .execute(&pool)
        .await;
    let term = sqlx::query("DELETE FROM terms WHERE id = ?")
        .bind(term_id)
        .execute(&pool)
        .await
        .unwrap_err();

    assert!(update.is_err());
    assert!(delete.is_err());
    assert!(is_foreign_key_violation(&term), "{term}");
}

#[tokio::test]
async fn br_p11_roster_exports_accept_only_known_kinds_and_mask_chars() {
    let (_dir, pool, term_id, _subject_id) = with_term_and_subject().await;
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    let insert = |kind: &'static str, mask_char: &'static str| {
        insert_roster_export(&pool, term_id, kind, mask_char, staff_id)
    };

    assert!(insert("posted_by_member", "asterisk").await.is_ok());
    assert!(insert("attendance", "circle").await.is_ok());
    assert!(insert("sign_in_sheet", "circle").await.is_err());
    assert!(insert("raw", "#").await.is_err());
}

#[tokio::test]
async fn br_p12_rebuilding_roster_exports_keeps_records_and_guards() {
    let (_dir, pool, term_id, _subject_id) = with_term_and_subject().await;
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    let id = insert_roster_export(&pool, term_id, "raw", "circle", staff_id)
        .await
        .unwrap();

    // 이미 적용된 표에 다시 돌려, 있던 기록을 옮기는지 본다
    sqlx::raw_sql(include_str!(
        "../../../migrations/20261205090000_add_attendance_to_roster_exports.sql"
    ))
    .execute(&pool)
    .await
    .unwrap();

    let kept: (i64, String) = sqlx::query_as("SELECT id, kind FROM roster_exports")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(kept, (id, "raw".to_owned()));
    let delete = sqlx::query("DELETE FROM roster_exports")
        .execute(&pool)
        .await;
    assert!(delete.is_err());
}

#[tokio::test]
async fn br_w8_selection_changes_allow_only_matching_status_moves() {
    let (_dir, pool, member_id, course_id, staff_id) = with_member_course_staff().await;
    let application_id = insert_application(&pool, member_id, course_id, "waitlisted", staff_id)
        .await
        .unwrap();
    let insert =
        |kind: &'static str, from: &'static str, to: &'static str, reason: Option<&'static str>| {
            insert_selection_change(&pool, application_id, kind, from, to, reason, staff_id)
        };

    for (kind, from, to, reason) in [
        ("withdrawn", "waitlisted", "withdrawn", None),
        ("accepted", "waitlisted", "selected", None),
        ("declined", "waitlisted", "withdrawn", None),
        ("unreachable", "waitlisted", "waitlisted", None),
        ("corrected", "withdrawn", "selected", Some("잘못 누름")),
    ] {
        insert(kind, from, to, reason).await.unwrap();
    }
    for (kind, from, to, reason) in [
        // 바로잡기는 사유가 있어야 한다
        ("corrected", "withdrawn", "waitlisted", None),
        // 수락은 대기에서만
        ("accepted", "selected", "selected", None),
        // 빈 사유는 없는 사유로 넣는다
        ("withdrawn", "selected", "withdrawn", Some("")),
        ("promoted", "waitlisted", "selected", None),
    ] {
        assert!(
            insert(kind, from, to, reason).await.is_err(),
            "{kind} {from} {to}"
        );
    }
}

#[tokio::test]
async fn keeps_only_one_organization() {
    let (_dir, pool) = open_temp().await;
    let insert = |id: i64| {
        sqlx::query("INSERT INTO organization (id, name, updated_at) VALUES (?, '기관', ?)")
            .bind(id)
            .bind(NOW)
            .execute(&pool)
    };

    insert(1).await.unwrap();

    assert!(insert(2).await.is_err());
}

/// 자유 수강 강좌(BR-T9) 바로 앞의 구조 변경.
const BEFORE_OPEN_COURSE: i64 = 20261214090000;

#[tokio::test]
async fn br_t9_migration_keeps_courses_and_their_links() {
    let dir = tempfile::tempdir().unwrap();
    let options = SqliteConnectOptions::new()
        .filename(file(dir.path()))
        .create_if_missing(true)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await
        .unwrap();
    MIGRATOR.run_to(BEFORE_OPEN_COURSE, &pool).await.unwrap();
    // 옛 구조에 강좌 둘과 수업 시간, 한 강좌에 신청
    let term_id = insert_term(&pool, "2027-1", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let subject_id = insert_subject(&pool, "요가", "요가", None).await.unwrap();
    let applied = insert_course(&pool, term_id, subject_id, Some("초급"), None)
        .await
        .unwrap();
    let empty = insert_course(&pool, term_id, subject_id, Some("중급"), None)
        .await
        .unwrap();
    insert_schedule(&pool, applied, 1, 600, 660, None)
        .await
        .unwrap();
    insert_schedule(&pool, empty, 2, 600, 660, None)
        .await
        .unwrap();
    let member_id = insert_member(&pool, "00001").await.unwrap();
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    insert_application(&pool, member_id, applied, "submitted", staff_id)
        .await
        .unwrap();

    MIGRATOR.run(&pool).await.unwrap();

    // 강좌는 그대로 신청 받는 강좌이고 정원도 남는다
    let courses: Vec<(i64, i64, Option<i64>)> =
        sqlx::query_as("SELECT id, takes_applications, capacity FROM courses ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(courses, [(applied, 1, Some(20)), (empty, 1, Some(20))]);
    // 외래 키 검사가 다시 켜졌고, 옮긴 뒤에도 어긋난 연결이 없다
    let foreign_keys = "SELECT CAST(foreign_keys AS TEXT) FROM pragma_foreign_keys";
    assert_eq!(text(&pool, foreign_keys).await, "1");
    let broken: Vec<(String,)> = sqlx::query_as("SELECT \"table\" FROM pragma_foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty(), "{broken:?}");
    // 신청이 있는 강좌는 여전히 지울 수 없고(BR-T6), 지운 강좌의 수업 시간은 함께 지워진다
    let in_use = sqlx::query("DELETE FROM courses WHERE id = ?")
        .bind(applied)
        .execute(&pool)
        .await
        .unwrap_err();
    assert!(is_foreign_key_violation(&in_use), "{in_use}");
    sqlx::query("DELETE FROM courses WHERE id = ?")
        .bind(empty)
        .execute(&pool)
        .await
        .unwrap();
    let schedules: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM course_schedules")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(schedules, 1);
}

#[tokio::test]
async fn br_t9_open_course_has_no_capacity() {
    let (_dir, pool) = open_temp().await;
    let term_id = insert_term(&pool, "2027-1", "2027-03-02", "2027-06-30")
        .await
        .unwrap();
    let subject_id = insert_subject(&pool, "탁구", "탁구", None).await.unwrap();
    let insert = |takes_applications: i64, capacity: Option<i64>, level: &'static str| {
        sqlx::query(
            "INSERT INTO courses (term_id, subject_id, level, takes_applications, capacity, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(term_id)
        .bind(subject_id)
        .bind(level)
        .bind(takes_applications)
        .bind(capacity)
        .bind(NOW)
        .bind(NOW)
        .execute(&pool)
    };

    insert(0, None, "개방").await.unwrap();
    assert!(insert(0, Some(20), "개방2").await.is_err());
    assert!(insert(1, None, "초급").await.is_err());
}

/// 데이터 폴더의 DB 파일(또는 보조 파일 `-wal`)에 `needle` 글자가 그대로 들어 있는지.
fn file_contains(dir: &std::path::Path, tail: &str, needle: &str) -> bool {
    let path = dir.join(format!("{FILE_NAME}{tail}"));
    std::fs::read(path).is_ok_and(|bytes| {
        bytes
            .windows(needle.len())
            .any(|window| window == needle.as_bytes())
    })
}

async fn add_instructor(pool: &SqlitePool, memo: &str) {
    sqlx::query(
        "INSERT INTO instructors (name, phone, memo, created_at, updated_at)
         VALUES ('더미강사', '01000000000', ?, 'x', 'x')",
    )
    .bind(memo)
    .execute(pool)
    .await
    .unwrap();
}

async fn checkpoint_truncate(pool: &SqlitePool) {
    sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn deleted_text_is_not_left_in_db_or_wal_file() {
    let (dir, pool) = open_temp().await;
    let marker = "더미지움마커";
    add_instructor(&pool, marker).await;
    // 이슈의 순서: WAL을 본 파일로 합친 뒤 지운다
    checkpoint_truncate(&pool).await;
    assert!(
        file_contains(dir.path(), "", marker),
        "합친 뒤에는 본 파일에 있다"
    );

    sqlx::query("DELETE FROM instructors")
        .execute(&pool)
        .await
        .unwrap();
    // 지운 글이 든 쪽이 그대로 WAL에 실리면 안 된다
    assert!(!file_contains(dir.path(), "-wal", marker), "WAL에 남음");
    checkpoint_truncate(&pool).await;

    assert!(!file_contains(dir.path(), "", marker), "DB 파일에 남음");
    assert!(
        !file_contains(dir.path(), "-wal", marker),
        "합친 뒤 WAL에 남음"
    );
}

#[tokio::test]
async fn every_pooled_connection_has_secure_delete_on() {
    let (_dir, pool) = open_temp().await;

    // 풀이 연결을 최대 8개까지 새로 만들도록 동시에 잡는다
    let mut held = Vec::new();
    for _ in 0..8 {
        held.push(pool.acquire().await.unwrap());
    }
    for conn in &mut held {
        let on: i64 = sqlx::query_scalar("PRAGMA secure_delete")
            .fetch_one(&mut **conn)
            .await
            .unwrap();
        assert_eq!(on, 1);
    }
}

#[tokio::test]
async fn merge_wal_removes_text_left_in_wal_file() {
    let (dir, pool) = open_temp().await;
    let marker = "더미합치기마커";
    add_instructor(&pool, marker).await;
    sqlx::query("DELETE FROM instructors")
        .execute(&pool)
        .await
        .unwrap();
    // 처음 쓴 때의 쪽 사본이 WAL에 남아 있다(secure_delete로도 못 덮는다)
    assert!(file_contains(dir.path(), "-wal", marker), "처음 상태");

    let result = merge_wal(dir.path()).await.unwrap();

    assert_eq!(result, WalMerge::Done);
    assert!(!file_contains(dir.path(), "-wal", marker), "WAL에 남음");
}

#[tokio::test]
async fn merge_wal_gives_up_quickly_while_a_reader_is_open() {
    let (dir, pool) = open_temp().await;
    let marker = "더미읽는중마커";
    add_instructor(&pool, marker).await;
    // 읽는 트랜잭션이 열린 뒤에 쓰기가 더 들어온다: 합치기가 끝까지 갈 수 없다
    let mut reader = pool.begin().await.unwrap();
    sqlx::query("SELECT count(*) FROM instructors")
        .fetch_one(&mut *reader)
        .await
        .unwrap();
    sqlx::query("DELETE FROM instructors")
        .execute(&pool)
        .await
        .unwrap();

    let started = std::time::Instant::now();
    let busy = merge_wal(dir.path()).await.unwrap();

    assert_eq!(busy, WalMerge::Busy);
    // 쓰기를 오래 막지 않는다(DB 연결 대기 5초가 아니라 짧게 포기)
    assert!(
        started.elapsed() < Duration::from_secs(2),
        "{:?}",
        started.elapsed()
    );
    reader.rollback().await.unwrap();
    assert_eq!(merge_wal(dir.path()).await.unwrap(), WalMerge::Done);
    assert!(!file_contains(dir.path(), "-wal", marker));
}
