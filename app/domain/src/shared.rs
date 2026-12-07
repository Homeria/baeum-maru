//! 여러 개념이 함께 쓰는 값 (ADR 0025).

pub(crate) mod hex;
mod personal;
mod phone;
mod text;

pub use personal::Personal;
pub(crate) use phone::phone_groups;
pub use phone::{InvalidPhoneNumber, PhoneNumber, format_phone_number};
pub(crate) use text::{optional_text, required_text};
