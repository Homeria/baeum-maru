use super::*;

#[tokio::test]
async fn fills_folder_that_does_not_exist_yet() {
    let parent = tempfile::tempdir().unwrap();
    let dir = parent.path().join("data");

    run(&dir).await.unwrap();

    assert!(dir.join("baeum-maru.db").is_file());
}

#[tokio::test]
async fn fills_empty_folder() {
    let dir = tempfile::tempdir().unwrap();

    run(dir.path()).await.unwrap();

    assert!(dir.path().join("baeum-maru.db").is_file());
}

/// sqlx는 SQL을 고정된 글자로만 받는다 (값을 끼워 넣다 생기는 실수를 막음)
async fn count(pool: &sqlx::SqlitePool, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

#[tokio::test]
async fn fills_staff_term_rooms_subjects_instructors_and_courses() {
    let dir = tempfile::tempdir().unwrap();

    let report = run(dir.path()).await.unwrap();

    let pool = db::open(dir.path()).await.unwrap();
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM staff").await, 4);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM terms").await, 1);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM rooms").await, 9);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM subjects").await, 9);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM courses").await, 13);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM instructors").await, 5);
    assert_eq!(
        count(
            &pool,
            "SELECT COUNT(*) FROM courses WHERE instructor_id IS NULL"
        )
        .await,
        4
    );
    assert_eq!(
        count(
            &pool,
            "SELECT COUNT(*) FROM courses WHERE takes_applications = 0"
        )
        .await,
        1
    );
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM course_schedules").await,
        17
    );
    assert!(!report.recovery_code.is_empty());
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM organization").await, 1);
}

#[tokio::test]
async fn fills_members_with_a_few_same_names() {
    let dir = tempfile::tempdir().unwrap();

    run(dir.path()).await.unwrap();

    let pool = db::open(dir.path()).await.unwrap();
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM members").await, 300);
    let same_names = count(
        &pool,
        "SELECT COUNT(*) FROM (SELECT name FROM members GROUP BY name HAVING COUNT(*) > 1)",
    )
    .await;
    assert_eq!(same_names, 3);
}

#[tokio::test]
async fn fills_applications_below_at_and_over_capacity() {
    let dir = tempfile::tempdir().unwrap();

    run(dir.path()).await.unwrap();

    let pool = db::open(dir.path()).await.unwrap();
    let rows: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT c.capacity, COUNT(a.id) FROM courses c
         LEFT JOIN applications a ON a.course_id = c.id
         WHERE c.takes_applications = 1
         GROUP BY c.id ORDER BY c.id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    // 스마트폰 활용 기초(정원 20)는 규칙 예외 3건이 더해져 36명
    let expected = [
        (20, 40),
        (20, 22),
        (15, 15),
        (30, 45),
        (12, 8),
        (30, 30),
        (10, 0),
        (15, 18),
        (12, 5),
        (20, 36),
        (5, 9),
        (10, 10),
    ];
    assert_eq!(rows, expected);
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM rule_overrides").await, 3);
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM application_deletions").await,
        5
    );
}

#[tokio::test]
async fn fills_priorities_with_one_course_over_capacity() {
    let dir = tempfile::tempdir().unwrap();

    run(dir.path()).await.unwrap();

    let pool = db::open(dir.path()).await.unwrap();
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM priority_reasons").await,
        2
    );
    // 반장 10건(신청 있는 강좌 11개 중 스마트폰 활용 심화 빼고), 국가유공자 2 + 6건
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM application_priorities").await,
        18
    );
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM priority_changes").await,
        18
    );
    // BR-S5: 자리 보장이 정원보다 많은 강좌는 스마트폰 활용 심화 하나
    let over: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT c.capacity, COUNT(DISTINCT p.application_id) AS guaranteed
         FROM courses c
         JOIN applications a ON a.course_id = c.id
         JOIN application_priorities p ON p.application_id = a.id
         GROUP BY c.id HAVING guaranteed > c.capacity",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(over, [(5, 6)]);
}

#[tokio::test]
async fn closes_one_course_with_withdrawals_and_contacts() {
    let dir = tempfile::tempdir().unwrap();

    run(dir.path()).await.unwrap();

    let pool = db::open(dir.path()).await.unwrap();
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM selection_closures").await,
        1
    );
    let changes: Vec<(String, String, String)> =
        sqlx::query_as("SELECT kind, from_status, to_status FROM selection_changes ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    let kinds: Vec<&str> = changes.iter().map(|(kind, _, _)| kind.as_str()).collect();
    assert_eq!(kinds, ["withdrawn", "withdrawn", "unreachable", "accepted"]);
    // 빈자리 1에 대기 3번이 연락할 차례
    let course_id: i64 = sqlx::query_scalar("SELECT course_id FROM selection_closures")
        .fetch_one(&pool)
        .await
        .unwrap();
    let result = crate::features::selection_results::repository::course_result(&pool, course_id)
        .await
        .unwrap();
    assert_eq!(result.open_seats, 1);
    let turns: Vec<(usize, bool)> = result
        .waitlisted
        .iter()
        .map(|w| (w.waitlist_number, w.contact_turn))
        .collect();
    assert_eq!(turns, [(1, false), (3, true)]);
}

#[tokio::test]
async fn leaves_folder_with_files_untouched() {
    let dir = tempfile::tempdir().unwrap();
    let existing = dir.path().join("baeum-maru.db");
    std::fs::write(&existing, b"real data").unwrap();

    let result = run(dir.path()).await;

    assert!(matches!(result, Err(SeedError::NotEmpty(_))));
    assert_eq!(std::fs::read(&existing).unwrap(), b"real data");
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
}
