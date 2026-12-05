//! 새 우선 배정 사유 확인.

use super::{PriorityError, PriorityMethod, PriorityReasonName};

/// 확인을 통과한 새 사유. DB에 저장하기 전의 모양이다.
///
/// BR-S10: 이름 겹침은 DB가 [`PriorityReasonName::key`]로 막는다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewPriorityReason {
    name: PriorityReasonName,
    method: PriorityMethod,
}

impl NewPriorityReason {
    /// 입력을 확인한다.
    ///
    /// # Errors
    ///
    /// 이름이 형식에 맞지 않으면 [`PriorityError`].
    pub fn parse(name: &str, method: PriorityMethod) -> Result<Self, PriorityError> {
        Ok(NewPriorityReason {
            name: PriorityReasonName::parse(name)?,
            method,
        })
    }

    /// 사유 이름.
    pub fn name(&self) -> &PriorityReasonName {
        &self.name
    }

    /// 배정 방식.
    pub fn method(&self) -> PriorityMethod {
        self.method
    }
}
