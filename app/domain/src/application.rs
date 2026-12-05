//! 신청 규칙(BR-A1~A4)과 규칙 예외(BR-A6, BR-A7) 판단 (목차, ADR 0025).

mod check;
mod reason;
mod rule;

pub use check::{CourseForRules, RuleViolation, check_application};
pub use reason::{Reason, ReasonError};
pub use rule::ApplicationRule;
