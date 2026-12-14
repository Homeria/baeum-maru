//! 강좌와 수업 시간 항목, 형식 확인 (목차, ADR 0025).

mod batch;
mod capacity;
mod enrollment;
mod error;
mod level_section;
mod new_course;
mod number;
mod schedule;

pub use batch::{BatchConflict, BatchConflictKind, find_batch_conflicts};
pub use capacity::Capacity;
pub use enrollment::Enrollment;
pub use error::CourseError;
pub use level_section::{LevelName, SectionName};
pub use new_course::{CourseInput, NewCourse};
pub use number::CourseNumber;
pub use schedule::{ClassTime, Schedule, ScheduleInput, weekday_from_number};
