//! 기기 승인 (BR-K14~K16, ADR 0003) (목차, ADR 0025).

mod approval;
mod name;

pub use approval::{APPROVAL_WINDOW, ApprovalCode, approval_time_left};
pub use name::{DeviceError, DeviceName};
