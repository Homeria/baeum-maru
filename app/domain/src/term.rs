//! 학기 항목과 형식 확인 (목차, ADR 0025).

mod application_rules;
mod error;
mod name;
mod new_term;
mod period;

pub use application_rules::{ApplicationRules, MaxApplications};
pub use error::TermError;
pub use name::TermName;
pub use new_term::{NewTerm, TermInput};
pub use period::TermPeriod;
