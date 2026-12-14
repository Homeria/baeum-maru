//! 강좌 기능의 오류. 같은 기능의 모든 층이 쓴다 (ADR 0023).

use baeum_domain::BatchConflictKind;

use crate::features::terms::error::SaveTermError;
use crate::infra::db::is_unique_violation;

/// 강좌가 가리키는 것 중 DB에 없는 것. 그 사이 다른 직원이 지웠을 수 있다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum MissingReference {
    #[error("목록에 없는 과목입니다. 다시 골라 주세요")]
    Subject,
    #[error("목록에 없는 강사입니다. 다시 골라 주세요")]
    Instructor,
    /// `row`는 요청의 몇 번째 수업 시간인지(1부터)다.
    #[error("{row}번째 수업 시간: 목록에 없는 강의실입니다. 다시 골라 주세요")]
    Room { row: usize },
}

/// 강좌를 저장하지 못했다.
#[derive(Debug, thiserror::Error)]
pub enum SaveCourseError {
    /// 강좌를 넣을 학기가 없다.
    #[error("학기를 찾지 못했습니다")]
    TermNotFound,
    /// 고른 과목, 강사, 강의실이 없다. 없는 것을 모두 모았다.
    #[error("목록에 없는 과목, 강사, 강의실을 골랐습니다")]
    MissingReferences(Vec<MissingReference>),
    /// BR-T3: 같은 학기 안에서 과목·수준·반이 모두 같은 강좌는 하나뿐이다.
    #[error("같은 학기에 같은 강좌가 있습니다")]
    Duplicate,
    /// BR-T8: 같은 학기 안에서 강좌 번호는 겹치지 않는다.
    #[error("같은 학기에 같은 강좌 번호가 있습니다")]
    DuplicateNumber,
    /// BR-T9: 신청이나 삭제 기록이 있는 강좌는 자유 수강 강좌로 바꿀 수 없다.
    #[error("신청 기록이 있는 강좌는 자유 수강 강좌로 바꿀 수 없습니다")]
    InUse,
    #[error("강좌를 저장하지 못했습니다: {0}")]
    Db(sqlx::Error),
}

impl From<sqlx::Error> for SaveCourseError {
    fn from(error: sqlx::Error) -> Self {
        // 번호 겹침(courses_number_in_term)은 저장 전에 먼저 찾으므로, 남는 UNIQUE 오류는
        // courses_unique_in_term뿐이다 (course_schedules에는 없다)
        if is_unique_violation(&error) {
            SaveCourseError::Duplicate
        } else {
            SaveCourseError::Db(error)
        }
    }
}

/// 강좌 여러 개를 저장하지 못했다. 하나도 저장하지 않았다.
///
/// 줄 번호(`row`, `earlier`)는 0부터 센다(요청의 `items` 자리와 같다).
#[derive(Debug, thiserror::Error)]
pub enum SaveCoursesError {
    /// 강좌를 넣을 학기가 없다.
    #[error("학기를 찾지 못했습니다")]
    TermNotFound,
    /// 줄마다 없는 과목, 강사, 강의실. (줄, 없는 것)
    #[error("목록에 없는 과목, 강사, 강의실을 골랐습니다")]
    MissingReferences(Vec<(usize, MissingReference)>),
    /// BR-T3, BR-T8: 겹친 줄들. 줄 순서이고, 한 줄에 BR-T3이 먼저다.
    #[error("겹치는 강좌가 있습니다")]
    Conflicts(Vec<RowConflict>),
    #[error("강좌를 저장하지 못했습니다: {0}")]
    Db(#[from] sqlx::Error),
}

/// 강좌 여러 개를 저장할 때 겹친 줄 하나.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RowConflict {
    /// 같은 요청의 앞 줄 `earlier`와 겹쳤다.
    Earlier {
        row: usize,
        earlier: usize,
        kind: BatchConflictKind,
    },
    /// 이미 저장된 강좌와 겹쳤다.
    Existing { row: usize, kind: BatchConflictKind },
}

impl RowConflict {
    /// 겹친 줄.
    pub fn row(self) -> usize {
        match self {
            RowConflict::Earlier { row, .. } | RowConflict::Existing { row, .. } => row,
        }
    }

    /// 무엇이 겹쳤는지.
    pub fn kind(self) -> BatchConflictKind {
        match self {
            RowConflict::Earlier { kind, .. } | RowConflict::Existing { kind, .. } => kind,
        }
    }
}

/// 새 학기 준비에서 가져올 강좌 칸(`courseIds`)의 잘못 (BR-T7).
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum CourseChoiceError {
    #[error("강좌를 가져올 학기를 고르지 않았습니다")]
    NoSourceTerm,
    #[error("같은 강좌를 두 번 골랐습니다")]
    Repeated,
    /// 그 사이 다른 직원이 강좌를 지웠을 수 있다.
    #[error("가져올 학기의 강좌가 아닙니다. 다시 골라 주세요")]
    NotInTerm,
}

/// 새 학기 준비를 저장하지 못했다. 학기와 강좌 모두 저장하지 않았다.
#[derive(Debug, thiserror::Error)]
pub enum TermSetupError {
    #[error(transparent)]
    Term(#[from] SaveTermError),
    /// 가져올 강좌가 그 학기에 없다.
    #[error("{0}")]
    Course(CourseChoiceError),
    #[error("강좌를 가져오지 못했습니다: {0}")]
    Db(#[from] sqlx::Error),
}
