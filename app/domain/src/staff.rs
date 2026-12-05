//! 직원 계정과 역할, PIN, 잠금 규칙 (BR-K) (목차, ADR 0025).

mod access;
mod account;
mod error;
mod lock;
mod name;
mod pin;

pub use access::{Action, Role};
pub use account::{NewStaff, StaffInput, StaffProfile, is_valid_on};
pub use error::StaffError;
pub use lock::{
    ACCOUNT_LOCK, FailedPin, MAX_FAILED_PINS, PinRefusal, SCREEN_LOCK, is_account_locked,
    is_screen_locked, record_failed_pin,
};
pub use name::StaffName;
pub use pin::Pin;
