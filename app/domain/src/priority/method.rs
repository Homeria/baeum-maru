//! 우선 배정 사유가 자리를 받는 방식(BR-S11).

/// 우선 배정 사유가 자리를 받는 방식(BR-S11).
///
/// 할당 정원, 정원 외 좌석 같은 방식은 아직 없다(ADR 0017).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PriorityMethod {
    /// 자리 보장. 선발 없이 당첨되고 정원에 들어간다(BR-S3~S5).
    Guaranteed,
}

impl PriorityMethod {
    /// 모든 방식.
    pub const ALL: [PriorityMethod; 1] = [PriorityMethod::Guaranteed];

    /// DB와 API에 쓰는 글자.
    pub fn code(self) -> &'static str {
        match self {
            PriorityMethod::Guaranteed => "guaranteed",
        }
    }

    /// [`PriorityMethod::code`]의 글자에서 방식을 찾는다. 모르는 글자면 `None`.
    pub fn from_code(code: &str) -> Option<Self> {
        PriorityMethod::ALL
            .into_iter()
            .find(|method| method.code() == code)
    }
}

#[cfg(test)]
mod tests;
