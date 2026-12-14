//! 한 요청에 담긴 여러 강좌끼리 겹치는지 (BR-T3, BR-T8).
//!
//! 이미 저장된 강좌와 겹치는지는 DB를 봐야 해서 서버가 따로 확인한다.

use std::collections::HashMap;
use std::collections::hash_map::Entry;

use super::{LevelName, NewCourse, SectionName};

/// 무엇이 겹쳤는지.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BatchConflictKind {
    /// BR-T3: 과목, 수준, 반이 모두 같다.
    SameCourse,
    /// BR-T8: 강좌 번호가 같다.
    SameNumber,
}

/// 앞 줄과 겹친 줄 하나. 줄 번호는 0부터 센다(요청의 `items` 자리와 같다).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BatchConflict {
    /// 겹친 줄.
    pub row: usize,
    /// 그 줄보다 먼저 나온, 같은 값을 가진 줄.
    pub earlier: usize,
    /// 무엇이 겹쳤는지.
    pub kind: BatchConflictKind,
}

/// `courses`에서 앞 줄과 겹치는 줄을 모두 찾는다. 줄 순서대로이고, 한 줄이 두 가지로 겹치면
/// BR-T3 겹침이 먼저다.
///
/// 처음 나온 줄은 겹친 것으로 보지 않는다. 비운 수준·반도 하나의 값으로 본다(BR-T3).
/// 번호가 없는 줄끼리는 겹치지 않는다(BR-T8).
pub fn find_batch_conflicts(courses: &[NewCourse]) -> Vec<BatchConflict> {
    let mut first_course: HashMap<(i64, Option<&str>, Option<&str>), usize> = HashMap::new();
    let mut first_number: HashMap<u16, usize> = HashMap::new();
    let mut conflicts = Vec::new();

    for (row, course) in courses.iter().enumerate() {
        let key = (
            course.subject_id(),
            course.level().map(LevelName::as_str),
            course.section().map(SectionName::as_str),
        );
        match first_course.entry(key) {
            Entry::Occupied(earlier) => conflicts.push(BatchConflict {
                row,
                earlier: *earlier.get(),
                kind: BatchConflictKind::SameCourse,
            }),
            Entry::Vacant(slot) => {
                slot.insert(row);
            }
        }
        if let Some(number) = course.number() {
            match first_number.entry(number.value()) {
                Entry::Occupied(earlier) => conflicts.push(BatchConflict {
                    row,
                    earlier: *earlier.get(),
                    kind: BatchConflictKind::SameNumber,
                }),
                Entry::Vacant(slot) => {
                    slot.insert(row);
                }
            }
        }
    }
    conflicts
}

#[cfg(test)]
mod tests;
