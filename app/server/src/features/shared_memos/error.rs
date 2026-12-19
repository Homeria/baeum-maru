//! 공용 메모 기능의 오류. 같은 기능의 모든 층이 쓴다 (ADR 0023).

/// 공용 메모를 지우지 못했다.
#[derive(Debug, thiserror::Error)]
pub enum DeleteMemoError {
    /// 없거나 쓴 지 30일이 지나 보이지 않는 메모다 (BR-N3).
    #[error("공용 메모가 없습니다")]
    NotFound,
    /// BR-N2: 쓴 사람과 관리자만 지운다.
    #[error("이 공용 메모를 지울 수 없는 역할입니다")]
    NotAllowed,
    #[error("공용 메모를 지우지 못했습니다: {0}")]
    Db(#[from] sqlx::Error),
}
