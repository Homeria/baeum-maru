//! 우선 배정 사유와 배정 방식(BR-S10, BR-S11, ADR 0017) (목차, ADR 0025).

mod error;
mod method;
mod new_reason;
mod reason_name;

pub use error::PriorityError;
pub use method::PriorityMethod;
pub use new_reason::NewPriorityReason;
pub use reason_name::PriorityReasonName;
