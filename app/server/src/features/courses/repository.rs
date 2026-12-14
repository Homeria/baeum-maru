//! 강좌와 수업 시간 저장, 목록, 고치기, 지우기.
//!
//! 강좌 한 줄과 수업 시간 여러 줄은 트랜잭션 하나로 함께 쓴다. 중간에 실패하면 모두 되돌린다.

use std::collections::HashMap;

use baeum_domain::{
    BatchConflictKind, Capacity, ClassTime, CourseNumber, LevelName, NewCourse, NewTerm, Schedule,
    SectionName, find_batch_conflicts, weekday_from_number,
};
use sqlx::{SqliteConnection, SqlitePool};
use time::{OffsetDateTime, Weekday};

use super::error::{
    CourseChoiceError, MissingReference, RowConflict, SaveCourseError, SaveCoursesError,
    TermSetupError,
};
use crate::features::terms::repository::{self as terms, TermSettings};
use crate::infra::db::{DeleteError, timestamp_text};

/// DB에 저장된 강좌 하나와 그 수업 시간.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CourseRecord {
    pub id: i64,
    pub term_id: i64,
    /// BR-T8: 강좌 번호. 없으면 `None`.
    pub number: Option<u16>,
    pub subject_id: i64,
    pub subject_name: String,
    pub level: Option<String>,
    pub section: Option<String>,
    /// BR-T9: `false`면 자유 수강 강좌다.
    pub takes_applications: bool,
    /// 신청 받는 강좌의 정원. 자유 수강 강좌는 `None`.
    pub capacity: Option<u16>,
    /// BR-I3: 정하지 않았으면 `None`.
    pub instructor: Option<CourseInstructor>,
    /// 요일, 시작 시각 순서.
    pub schedules: Vec<ScheduleRecord>,
}

/// 강좌의 강사. 목록에 보여 줄 만큼만.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CourseInstructor {
    pub id: i64,
    pub name: String,
}

/// 저장된 수업 시간 한 줄.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScheduleRecord {
    pub weekday: Weekday,
    pub start: ClassTime,
    pub end: ClassTime,
    pub room: Option<ScheduleRoom>,
}

/// 수업 시간에 붙은 강의실. 목록에 보여 줄 만큼만.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScheduleRoom {
    pub id: i64,
    pub building: String,
    pub name: String,
}

/// 확인을 통과한 강좌를 `term_id` 학기에 저장하고 새 `id`를 돌려준다.
///
/// 확인하고 저장하므로 `BEGIN IMMEDIATE`로 한다 (ADR 0005). 보통 `BEGIN`이면 동시에
/// 저장할 때 기다리지 않고 "database is locked"로 실패한다.
pub async fn insert(
    pool: &SqlitePool,
    term_id: i64,
    course: &NewCourse,
    now: OffsetDateTime,
) -> Result<i64, SaveCourseError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    if !exists(
        &mut tx,
        "SELECT EXISTS (SELECT 1 FROM terms WHERE id = ?)",
        term_id,
    )
    .await?
    {
        return Err(SaveCourseError::TermNotFound);
    }
    check_references(&mut tx, course).await?;
    check_number(&mut tx, term_id, course.number(), None).await?;

    let id = insert_in(&mut tx, term_id, course, &timestamp_text(now)).await?;
    tx.commit().await?;
    Ok(id)
}

/// 확인을 통과한 강좌 여러 개를 `term_id` 학기에 모두 저장하거나 하나도 저장하지 않는다.
/// 새 `id`를 `courses` 순서대로 돌려준다.
///
/// 줄마다 없는 과목·강사·강의실을 먼저 모두 찾고, 그다음 겹침을 모두 찾는다. 겹침은 요청 안의
/// 앞 줄과 겹친 것(BR-T3, BR-T8)을 먼저 보고, 없으면 이미 저장된 강좌와 겹치는지 본다.
/// [`insert`]처럼 `BEGIN IMMEDIATE`로 한다.
pub async fn insert_many(
    pool: &SqlitePool,
    term_id: i64,
    courses: &[NewCourse],
    now: OffsetDateTime,
) -> Result<Vec<i64>, SaveCoursesError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    if !exists(
        &mut tx,
        "SELECT EXISTS (SELECT 1 FROM terms WHERE id = ?)",
        term_id,
    )
    .await?
    {
        return Err(SaveCoursesError::TermNotFound);
    }
    let mut missing = Vec::new();
    for (row, course) in courses.iter().enumerate() {
        for reference in missing_references(&mut tx, course).await? {
            missing.push((row, reference));
        }
    }
    if !missing.is_empty() {
        return Err(SaveCoursesError::MissingReferences(missing));
    }
    let conflicts = conflicts(&mut tx, term_id, courses).await?;
    if !conflicts.is_empty() {
        return Err(SaveCoursesError::Conflicts(conflicts));
    }

    let now = timestamp_text(now);
    let mut ids = Vec::with_capacity(courses.len());
    for course in courses {
        ids.push(insert_in(&mut tx, term_id, course, &now).await?);
    }
    tx.commit().await?;
    Ok(ids)
}

/// 줄마다 겹침. 같은 줄의 같은 종류는 요청 안의 앞 줄과 겹친 것 하나만 적는다.
async fn conflicts(
    conn: &mut SqliteConnection,
    term_id: i64,
    courses: &[NewCourse],
) -> Result<Vec<RowConflict>, sqlx::Error> {
    let in_batch = find_batch_conflicts(courses);
    let mut conflicts = Vec::new();
    for (row, course) in courses.iter().enumerate() {
        for kind in [BatchConflictKind::SameCourse, BatchConflictKind::SameNumber] {
            let earlier = in_batch
                .iter()
                .find(|conflict| conflict.row == row && conflict.kind == kind)
                .map(|conflict| conflict.earlier);
            let conflict = match earlier {
                Some(earlier) => Some(RowConflict::Earlier { row, earlier, kind }),
                None if taken(conn, term_id, course, kind).await? => {
                    Some(RowConflict::Existing { row, kind })
                }
                None => None,
            };
            conflicts.extend(conflict);
        }
    }
    Ok(conflicts)
}

/// 이미 저장된 `term_id` 학기 강좌와 `kind`로 겹치는지. 번호가 없으면 번호로는 겹치지 않는다.
async fn taken(
    conn: &mut SqliteConnection,
    term_id: i64,
    course: &NewCourse,
    kind: BatchConflictKind,
) -> Result<bool, sqlx::Error> {
    match kind {
        // courses_unique_in_term 색인과 같게 비운 수준·반을 빈 글자로 바꿔 비교한다
        BatchConflictKind::SameCourse => {
            sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM courses
                 WHERE term_id = ? AND subject_id = ?
                   AND IFNULL(level, '') = IFNULL(?, '') AND IFNULL(section, '') = IFNULL(?, ''))",
            )
            .bind(term_id)
            .bind(course.subject_id())
            .bind(course.level().map(LevelName::as_str))
            .bind(course.section().map(SectionName::as_str))
            .fetch_one(conn)
            .await
        }
        BatchConflictKind::SameNumber => {
            let Some(number) = course.number() else {
                return Ok(false);
            };
            sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM courses WHERE term_id = ? AND number = ?)",
            )
            .bind(term_id)
            .bind(number.value())
            .fetch_one(conn)
            .await
        }
    }
}

/// 확인을 마친 강좌 하나와 그 수업 시간을 넣고 새 `id`를 돌려준다. 트랜잭션은 부른 쪽이 연다.
async fn insert_in(
    conn: &mut SqliteConnection,
    term_id: i64,
    course: &NewCourse,
    now: &str,
) -> Result<i64, sqlx::Error> {
    let id = sqlx::query(
        "INSERT INTO courses
             (term_id, number, subject_id, level, section, takes_applications, capacity,
              instructor_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(term_id)
    .bind(course.number().map(CourseNumber::value))
    .bind(course.subject_id())
    .bind(course.level().map(LevelName::as_str))
    .bind(course.section().map(SectionName::as_str))
    .bind(course.enrollment().takes_applications())
    .bind(course.enrollment().capacity().map(Capacity::value))
    .bind(course.instructor_id())
    .bind(now)
    .bind(now)
    .execute(&mut *conn)
    .await?
    .last_insert_rowid();
    insert_schedules(conn, id, course.schedules()).await?;
    Ok(id)
}

/// `id`인 강좌의 칸과 수업 시간을 모두 `course`로 바꾸고 고친 뒤 모습을 돌려준다.
/// 없으면 `None`. 학기는 바꾸지 않는다.
///
/// 수업 시간은 줄을 하나하나 맞추지 않고 모두 지운 뒤 다시 넣는다.
/// [`insert`]처럼 `BEGIN IMMEDIATE`로 한다.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    course: &NewCourse,
    now: OffsetDateTime,
) -> Result<Option<CourseRecord>, SaveCourseError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let term_id: Option<i64> = sqlx::query_scalar("SELECT term_id FROM courses WHERE id = ?")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(term_id) = term_id else {
        return Ok(None);
    };
    check_references(&mut tx, course).await?;
    check_number(&mut tx, term_id, course.number(), Some(id)).await?;
    if !course.enrollment().takes_applications() {
        check_no_applications(&mut tx, id).await?;
    }

    sqlx::query(
        "UPDATE courses SET number = ?, subject_id = ?, level = ?, section = ?,
                takes_applications = ?, capacity = ?, instructor_id = ?, updated_at = ?
         WHERE id = ?",
    )
    .bind(course.number().map(CourseNumber::value))
    .bind(course.subject_id())
    .bind(course.level().map(LevelName::as_str))
    .bind(course.section().map(SectionName::as_str))
    .bind(course.enrollment().takes_applications())
    .bind(course.enrollment().capacity().map(Capacity::value))
    .bind(course.instructor_id())
    .bind(timestamp_text(now))
    .bind(id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM course_schedules WHERE course_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    insert_schedules(&mut tx, id, course.schedules()).await?;

    tx.commit().await?;
    Ok(get(pool, id).await?)
}

/// `term_id` 학기의 강좌를 모두 읽는다. 강좌 번호 순서이고(BR-T8), 번호가 없는 강좌는 그 뒤에
/// 과목 이름 순서, 같은 과목은 등록한 순서다.
///
/// 수준(초급, 중급…)은 글자 순서로 늘어놓으면 어색해서 등록 순서를 따른다.
pub async fn list(pool: &SqlitePool, term_id: i64) -> Result<Vec<CourseRecord>, sqlx::Error> {
    let mut conn = pool.acquire().await?;
    list_in(&mut conn, term_id).await
}

/// [`list`]를 트랜잭션 안에서 읽는다.
pub async fn list_in(
    conn: &mut SqliteConnection,
    term_id: i64,
) -> Result<Vec<CourseRecord>, sqlx::Error> {
    read(conn, Filter::Term(term_id)).await
}

/// `id`인 강좌를 읽는다. 없으면 `None`.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Option<CourseRecord>, sqlx::Error> {
    let mut conn = pool.acquire().await?;
    Ok(read(&mut conn, Filter::Course(id))
        .await?
        .into_iter()
        .next())
}

/// `id`인 강좌와 그 수업 시간을 지운다. 지웠으면 `true`, 없으면 `false`.
///
/// BR-T6: 신청이나 삭제 기록이 있는 강좌는 [`DeleteError::InUse`]. 두 테이블의 외래 키가 막는다.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<bool, DeleteError> {
    // 수업 시간은 외래 키의 ON DELETE CASCADE가 함께 지운다
    let result = sqlx::query("DELETE FROM courses WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(result.rows_affected() > 0)
}

/// 새 학기 준비에서 가져올 강좌. 모두 `from_term_id` 학기의 강좌여야 한다.
#[derive(Debug, Clone, Copy)]
pub struct CourseCopy<'a> {
    pub from_term_id: i64,
    pub course_ids: &'a [i64],
}

/// 새 학기를 저장하고 `copy`의 강좌를 그 학기로 복사한다(새 학기 준비, BR-T7). 새 학기 `id`를 돌려준다.
///
/// 강좌 번호, 과목, 수준, 반, 신청 받는지와 정원, 강사, 수업 시간(강의실 포함)만 복사한다.
/// 한 학기의 강좌끼리는 번호가 겹치지 않으므로 새 학기에서도 겹치지 않는다(BR-T8).
/// 신청, 추첨 기록, 선발 마감은 다른 테이블에 있어 따라오지 않는다. 하나라도 실패하면 학기까지 모두 되돌린다.
/// 확인하고 저장하므로 [`insert`]처럼 `BEGIN IMMEDIATE`로 한다.
pub async fn setup_term(
    pool: &SqlitePool,
    term: &NewTerm,
    settings: TermSettings,
    copy: Option<CourseCopy<'_>>,
    now: OffsetDateTime,
) -> Result<i64, TermSetupError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let term_id = terms::insert_in(&mut tx, term, settings, now).await?;
    if let Some(copy) = copy {
        let now = timestamp_text(now);
        for &course_id in copy.course_ids {
            copy_course(&mut tx, course_id, copy.from_term_id, term_id, &now).await?;
        }
    }
    tx.commit().await?;
    Ok(term_id)
}

/// `from_term_id` 학기의 강좌 `course_id`와 그 수업 시간을 `to_term_id` 학기로 복사한다.
/// 그 학기에 없는 강좌면 [`CourseChoiceError::NotInTerm`].
async fn copy_course(
    conn: &mut SqliteConnection,
    course_id: i64,
    from_term_id: i64,
    to_term_id: i64,
    now: &str,
) -> Result<(), TermSetupError> {
    let result = sqlx::query(
        "INSERT INTO courses
             (term_id, number, subject_id, level, section, takes_applications, capacity,
              instructor_id, created_at, updated_at)
         SELECT ?, number, subject_id, level, section, takes_applications, capacity,
                instructor_id, ?, ?
         FROM courses WHERE id = ? AND term_id = ?",
    )
    .bind(to_term_id)
    .bind(now)
    .bind(now)
    .bind(course_id)
    .bind(from_term_id)
    .execute(&mut *conn)
    .await?;
    if result.rows_affected() == 0 {
        return Err(TermSetupError::Course(CourseChoiceError::NotInTerm));
    }
    sqlx::query(
        "INSERT INTO course_schedules (course_id, weekday, start_minute, end_minute, room_id)
         SELECT ?, weekday, start_minute, end_minute, room_id
         FROM course_schedules WHERE course_id = ?",
    )
    .bind(result.last_insert_rowid())
    .bind(course_id)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// `term_id` 학기의 강좌 id. 새 학기 준비에서 고른 강좌가 그 학기 것인지 미리 볼 때 쓴다.
pub async fn ids_in_term(pool: &SqlitePool, term_id: i64) -> Result<Vec<i64>, sqlx::Error> {
    sqlx::query_scalar("SELECT id FROM courses WHERE term_id = ?")
        .bind(term_id)
        .fetch_all(pool)
        .await
}

/// `sql`(`SELECT EXISTS (…)`)의 답. sqlx는 코드에 적어 둔 SQL(`&'static str`)만 받는다.
async fn exists(
    conn: &mut SqliteConnection,
    sql: &'static str,
    id: i64,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(sql).bind(id).fetch_one(conn).await
}

/// 고른 과목, 강사, 강의실이 모두 있는지. 없는 것을 모두 모아 알린다.
async fn check_references(
    conn: &mut SqliteConnection,
    course: &NewCourse,
) -> Result<(), SaveCourseError> {
    let missing = missing_references(conn, course).await?;
    if missing.is_empty() {
        Ok(())
    } else {
        Err(SaveCourseError::MissingReferences(missing))
    }
}

/// 고른 과목, 강사, 강의실 가운데 DB에 없는 것. 모두 있으면 비어 있다.
///
/// 외래 키 오류로는 어느 것이 없는지 알 수 없어서 먼저 찾아본다.
async fn missing_references(
    conn: &mut SqliteConnection,
    course: &NewCourse,
) -> Result<Vec<MissingReference>, sqlx::Error> {
    let mut missing = Vec::new();
    let subject_sql = "SELECT EXISTS (SELECT 1 FROM subjects WHERE id = ?)";
    if !exists(conn, subject_sql, course.subject_id()).await? {
        missing.push(MissingReference::Subject);
    }
    let instructor_sql = "SELECT EXISTS (SELECT 1 FROM instructors WHERE id = ?)";
    if let Some(instructor_id) = course.instructor_id()
        && !exists(conn, instructor_sql, instructor_id).await?
    {
        missing.push(MissingReference::Instructor);
    }
    let room_sql = "SELECT EXISTS (SELECT 1 FROM rooms WHERE id = ?)";
    for (index, schedule) in course.schedules().iter().enumerate() {
        if let Some(room_id) = schedule.room_id()
            && !exists(conn, room_sql, room_id).await?
        {
            missing.push(MissingReference::Room { row: index + 1 });
        }
    }
    Ok(missing)
}

/// BR-T8: `term_id` 학기에 `number`를 쓰는 다른 강좌가 있으면 [`SaveCourseError::DuplicateNumber`].
/// 번호가 없으면 넘어간다. `except`는 고치는 강좌 자신이다.
///
/// DB 색인도 막지만, UNIQUE 오류로는 BR-T3과 구분할 수 없어서 먼저 찾아본다.
/// 저장과 같은 `BEGIN IMMEDIATE` 트랜잭션 안이라 그 사이 다른 직원이 끼어들지 못한다.
async fn check_number(
    conn: &mut SqliteConnection,
    term_id: i64,
    number: Option<CourseNumber>,
    except: Option<i64>,
) -> Result<(), SaveCourseError> {
    let Some(number) = number else {
        return Ok(());
    };
    let taken: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM courses WHERE term_id = ? AND number = ? AND id IS NOT ?)",
    )
    .bind(term_id)
    .bind(number.value())
    .bind(except)
    .fetch_one(conn)
    .await?;
    if taken {
        Err(SaveCourseError::DuplicateNumber)
    } else {
        Ok(())
    }
}

/// BR-T9: 신청이나 삭제 기록이 있는 강좌는 자유 수강 강좌로 바꿀 수 없다([`SaveCourseError::InUse`]).
async fn check_no_applications(
    conn: &mut SqliteConnection,
    course_id: i64,
) -> Result<(), SaveCourseError> {
    let in_use: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM applications WHERE course_id = ?1)
             OR EXISTS (SELECT 1 FROM application_deletions WHERE course_id = ?1)",
    )
    .bind(course_id)
    .fetch_one(conn)
    .await?;
    if in_use {
        Err(SaveCourseError::InUse)
    } else {
        Ok(())
    }
}

async fn insert_schedules(
    conn: &mut SqliteConnection,
    course_id: i64,
    schedules: &[Schedule],
) -> Result<(), sqlx::Error> {
    for schedule in schedules {
        sqlx::query(
            "INSERT INTO course_schedules (course_id, weekday, start_minute, end_minute, room_id)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(course_id)
        .bind(schedule.weekday().number_from_monday())
        .bind(schedule.start().minutes())
        .bind(schedule.end().minutes())
        .bind(schedule.room_id())
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// 어떤 강좌들을 읽을지.
#[derive(Clone, Copy)]
enum Filter {
    /// 한 학기의 강좌 모두.
    Term(i64),
    /// 강좌 하나.
    Course(i64),
}

/// 강좌를 읽는 SQL. `$filter`는 `courses`(별칭 `c`)를 거르는 조건이다.
///
/// 컴파일할 때 글자를 이어 붙여 SQL을 코드에 적어 둔 것과 같게 만든다.
macro_rules! courses_sql {
    ($filter:literal) => {
        concat!(
            "SELECT c.id, c.term_id, c.number, c.subject_id, s.name AS subject_name,
                    c.level, c.section, c.takes_applications, c.capacity, c.instructor_id,
                    i.name AS instructor_name
             FROM courses c
             JOIN subjects s ON s.id = c.subject_id
             LEFT JOIN instructors i ON i.id = c.instructor_id
             WHERE ",
            $filter,
            " ORDER BY c.number IS NULL, c.number, s.name, c.id"
        )
    };
}

/// 수업 시간을 읽는 SQL. `$filter`는 [`courses_sql`]과 같다.
macro_rules! schedules_sql {
    ($filter:literal) => {
        concat!(
            "SELECT cs.course_id, cs.weekday, cs.start_minute, cs.end_minute,
                    cs.room_id, r.building AS room_building, r.name AS room_name
             FROM course_schedules cs
             JOIN courses c ON c.id = cs.course_id
             LEFT JOIN rooms r ON r.id = cs.room_id
             WHERE ",
            $filter,
            " ORDER BY cs.weekday, cs.start_minute"
        )
    };
}

impl Filter {
    /// (강좌 SQL, 수업 시간 SQL, 거르는 값)
    fn queries(self) -> (&'static str, &'static str, i64) {
        match self {
            Filter::Term(id) => (
                courses_sql!("c.term_id = ?"),
                schedules_sql!("c.term_id = ?"),
                id,
            ),
            Filter::Course(id) => (courses_sql!("c.id = ?"), schedules_sql!("c.id = ?"), id),
        }
    }
}

#[derive(sqlx::FromRow)]
struct CourseRow {
    id: i64,
    term_id: i64,
    number: Option<u16>,
    subject_id: i64,
    subject_name: String,
    level: Option<String>,
    section: Option<String>,
    takes_applications: bool,
    capacity: Option<u16>,
    instructor_id: Option<i64>,
    instructor_name: Option<String>,
}

#[derive(sqlx::FromRow)]
struct ScheduleRow {
    course_id: i64,
    weekday: u8,
    start_minute: u16,
    end_minute: u16,
    room_id: Option<i64>,
    room_building: Option<String>,
    room_name: Option<String>,
}

impl TryFrom<ScheduleRow> for ScheduleRecord {
    type Error = sqlx::Error;

    /// 테이블 CHECK가 막는 값이라 실패하면 DB가 망가진 것이다.
    fn try_from(row: ScheduleRow) -> Result<Self, Self::Error> {
        let weekday = weekday_from_number(row.weekday);
        let start = ClassTime::from_minutes(row.start_minute);
        let end = ClassTime::from_minutes(row.end_minute);
        let (Some(weekday), Some(start), Some(end)) = (weekday, start, end) else {
            return Err(sqlx::Error::Decode("수업 시간 값이 범위 밖입니다".into()));
        };
        let room = match (row.room_id, row.room_building, row.room_name) {
            (Some(id), Some(building), Some(name)) => Some(ScheduleRoom { id, building, name }),
            _ => None,
        };
        Ok(ScheduleRecord {
            weekday,
            start,
            end,
            room,
        })
    }
}

/// 강좌들을 읽고, 수업 시간을 따로 읽어 강좌마다 붙인다.
async fn read(
    conn: &mut SqliteConnection,
    filter: Filter,
) -> Result<Vec<CourseRecord>, sqlx::Error> {
    let (courses_sql, schedules_sql, id) = filter.queries();
    let courses: Vec<CourseRow> = sqlx::query_as(courses_sql)
        .bind(id)
        .fetch_all(&mut *conn)
        .await?;
    let schedules: Vec<ScheduleRow> = sqlx::query_as(schedules_sql)
        .bind(id)
        .fetch_all(&mut *conn)
        .await?;

    let mut by_course: HashMap<i64, Vec<ScheduleRecord>> = HashMap::new();
    for row in schedules {
        let course_id = row.course_id;
        by_course
            .entry(course_id)
            .or_default()
            .push(ScheduleRecord::try_from(row)?);
    }
    Ok(courses
        .into_iter()
        .map(|row| CourseRecord {
            schedules: by_course.remove(&row.id).unwrap_or_default(),
            instructor: match (row.instructor_id, row.instructor_name) {
                (Some(id), Some(name)) => Some(CourseInstructor { id, name }),
                _ => None,
            },
            id: row.id,
            term_id: row.term_id,
            number: row.number,
            subject_id: row.subject_id,
            subject_name: row.subject_name,
            level: row.level,
            section: row.section,
            takes_applications: row.takes_applications,
            capacity: row.capacity,
        })
        .collect())
}

/// 모든 강좌의 화면 이름(과목, 수준, 반). 강좌 id로 찾는다. 예: 백업 목록의 "추첨 직전 · 요가 초급"
pub async fn names(pool: &SqlitePool) -> Result<HashMap<i64, String>, sqlx::Error> {
    let rows: Vec<(i64, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT c.id, s.name, c.level, c.section
         FROM courses c JOIN subjects s ON s.id = c.subject_id",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, subject, level, section)| {
            let name = course_name(&subject, level.as_deref(), section.as_deref());
            (id, name)
        })
        .collect())
}

/// 화면의 강좌 이름과 같다: 과목, 수준, 반을 띄어 잇는다.
pub(crate) fn course_name(subject: &str, level: Option<&str>, section: Option<&str>) -> String {
    [Some(subject), level, section]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" ")
}
