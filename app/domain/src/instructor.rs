//! 강사 항목과 형식 확인(BR-I1). 목차, ADR 0025.

mod error;
mod memo;
mod name;
mod new_instructor;

pub use error::InstructorError;
pub use memo::InstructorMemo;
pub use name::InstructorName;
pub use new_instructor::{InstructorInput, NewInstructor};
