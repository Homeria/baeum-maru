//! 포기하기 전 상태와 바로잡기(BR-W8).

/// 포기하기 전 상태. 잘못 처리 바로잡기(BR-W8)가 이 상태로 되돌린다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WithdrawnFrom {
    /// 당첨이었다.
    Selected,
    /// 대기였다.
    Waitlisted,
}

impl WithdrawnFrom {
    /// 바로잡기로 이 상태로 돌아갈 수 있는지.
    ///
    /// BR-W8: 당첨이었으면 빈자리가 있어야 한다. 대기였으면 원래 순번으로 늘 돌아간다.
    pub fn can_restore(self, open_seats: usize) -> bool {
        match self {
            WithdrawnFrom::Selected => open_seats > 0,
            WithdrawnFrom::Waitlisted => true,
        }
    }
}

#[cfg(test)]
mod tests;
