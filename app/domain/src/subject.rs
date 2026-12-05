//! 과목 항목과 형식 확인 (목차, ADR 0025).

mod category;
mod error;
mod name;
mod new_subject;

pub use category::CategoryName;
pub use error::SubjectError;
pub use name::SubjectName;
pub use new_subject::{NewSubject, SubjectInput};
