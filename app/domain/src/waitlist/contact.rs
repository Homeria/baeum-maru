//! 대기자 연락 결과(BR-W2)와 연락할 차례(BR-W1, BR-W5).

/// 대기자에게 연락한 결과(BR-W2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContactResult {
    /// 수락. 빈자리가 있으면 당첨이 된다(BR-W3).
    Accepted,
    /// 거절. 포기가 된다(BR-W4).
    Declined,
    /// 연락 안 됨. 대기 순번을 그대로 두고 다음 순번이 차례가 된다(BR-W5).
    Unreachable,
}

impl ContactResult {
    /// 모든 결과. 화면 순서.
    pub const ALL: [ContactResult; 3] = [
        ContactResult::Accepted,
        ContactResult::Declined,
        ContactResult::Unreachable,
    ];

    /// DB와 JSON에 쓰는 이름. 예: `unreachable`
    pub fn code(self) -> &'static str {
        match self {
            ContactResult::Accepted => "accepted",
            ContactResult::Declined => "declined",
            ContactResult::Unreachable => "unreachable",
        }
    }

    /// [`ContactResult::code`]의 이름에서 결과를 찾는다. 모르는 이름이면 `None`.
    pub fn from_code(code: &str) -> Option<Self> {
        ContactResult::ALL
            .into_iter()
            .find(|result| result.code() == code)
    }
}

/// 대기자 한 명. 연락할 차례를 정할 때 쓴다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Waiting {
    /// 신청 id.
    pub application_id: i64,
    /// 마지막으로 남긴 연락 결과. 연락한 적이 없으면 `None`.
    pub last_contact: Option<ContactResult>,
}

/// 지금 연락할 차례인 대기자들의 신청 id. 대기 순번 순서다.
///
/// `waiting`은 대기 순번 순서여야 한다. 앞에서부터 빈자리 수만큼 고르고, 마지막 연락이
/// "연락 안 됨"인 대기자는 건너뛴다(BR-W1, BR-W5). 차례는 저장하지 않고 이렇게 그때그때 정한다.
pub fn contact_turns(waiting: &[Waiting], open_seats: usize) -> Vec<i64> {
    waiting
        .iter()
        .filter(|entry| entry.last_contact != Some(ContactResult::Unreachable))
        .take(open_seats)
        .map(|entry| entry.application_id)
        .collect()
}

#[cfg(test)]
mod tests;
