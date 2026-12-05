//! 접속 기록 보기 (BR-K13). 기록 남기기는 공통층 `infra::access_log`에 있다 (ADR 0026).

mod dto;
pub(crate) mod handler;
pub(crate) mod repository;
#[cfg(test)]
mod tests;
