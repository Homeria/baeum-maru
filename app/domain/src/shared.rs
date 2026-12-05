//! 여러 개념이 함께 쓰는 값 (ADR 0025).

mod personal;
mod phone;

pub use personal::Personal;
pub(crate) use phone::phone_groups;
pub use phone::{InvalidPhoneNumber, PhoneNumber, format_phone_number};
