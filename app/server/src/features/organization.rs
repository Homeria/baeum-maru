//! 기관 이름 (BR-O1, BR-O2). 단순한 기능이라 service 없이 handler와 repository만 둔다 (ADR 0023).
//!
//! 로그인 전에도 보이는 이름이라 읽기는 처음 설정(`GET /api/setup`)이 함께 돌려준다.

pub(crate) mod dto;
pub(crate) mod handler;
pub(crate) mod repository;
#[cfg(test)]
mod tests;
