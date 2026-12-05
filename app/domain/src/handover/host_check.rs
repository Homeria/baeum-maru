//! 기억한 호스트와 만난 호스트 견주기(BR-H4, BR-H5).

use super::DataBundleId;

/// 호스트가 가진 데이터가 무엇이고 몇 번째 호스트인지(BR-H4).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HostIdentity {
    /// 어느 기관 데이터인지.
    pub bundle_id: DataBundleId,
    /// 넘겨받은 횟수 + 1. 처음 만든 데이터는 1이다.
    pub generation: u32,
}

/// 접속 PC가 기억한 호스트와 지금 만난 호스트를 견준 결과(BR-H5).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostCheck {
    /// 처음 붙는다. 기억해 둔다.
    First,
    /// 같은 묶음, 같은 세대.
    Same,
    /// 같은 묶음, 더 새 세대. 넘겨받은 새 호스트다. 새 세대를 기억한다.
    Newer,
    /// 같은 묶음, 더 옛 세대. 넘기기 전 옛 호스트다. 붙지 않는다.
    Older,
    /// 다른 묶음. 다른 데이터의 호스트다. 붙지 않는다.
    OtherBundle,
}

impl HostCheck {
    /// 이 호스트에 붙어도 되는지.
    pub fn can_connect(self) -> bool {
        matches!(self, HostCheck::First | HostCheck::Same | HostCheck::Newer)
    }
}

/// 기억한 호스트(`None`이면 처음)와 만난 호스트를 견준다(BR-H5).
pub fn check_host(remembered: Option<HostIdentity>, seen: HostIdentity) -> HostCheck {
    let Some(remembered) = remembered else {
        return HostCheck::First;
    };
    if remembered.bundle_id != seen.bundle_id {
        return HostCheck::OtherBundle;
    }
    match seen.generation.cmp(&remembered.generation) {
        std::cmp::Ordering::Equal => HostCheck::Same,
        std::cmp::Ordering::Greater => HostCheck::Newer,
        std::cmp::Ordering::Less => HostCheck::Older,
    }
}

#[cfg(test)]
mod tests;
