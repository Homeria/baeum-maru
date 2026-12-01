//! 강좌 (BR-T3, BR-T4, BR-T6)와 새 학기 준비 (BR-T7). 단순한 기능이라 service 없이 handler와
//! repository만 둔다. 학기를 읽고, 새 학기 준비에서는 학기도 저장한다 (ADR 0023).

mod dto;
pub(crate) mod error;
pub(crate) mod handler;
pub(crate) mod repository;
#[cfg(test)]
mod tests;
