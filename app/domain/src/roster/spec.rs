//! 명단 설정: 고른 칸과 가림을 규칙(BR-P2~P7, BR-P12)에 맞춰 확인한다.

use super::{MaskChar, RosterColumn, RosterKind};

/// 직원이 내보내기 창에서 고른 것. 확인 전이다.
#[derive(Debug, Clone, Copy)]
pub struct RosterChoice<'a> {
    /// 명단 종류.
    pub kind: RosterKind,
    /// 넣겠다고 고른 칸. 늘 넣는 칸은 적지 않아도 들어간다.
    pub include: &'a [RosterColumn],
    /// 가리겠다고 고른 칸. 넣지 않은 칸은 무시한다.
    pub mask: &'a [RosterColumn],
    /// 가림 글자.
    pub mask_char: MaskChar,
}

/// 명단 종류에서 고를 수 없는 칸을 골랐다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum RosterError {
    /// 그 종류에서 넣을지 고를 수 없는 칸. 예: 게시용에 우선 배정 사유
    #[error("이 명단에서 넣을지 고를 수 없는 칸입니다: {}", .0.label())]
    NotIncludable(RosterColumn),
    /// 그 종류에서 가릴지 고를 수 없는 칸. 예: 원본의 성별
    #[error("이 명단에서 가릴지 고를 수 없는 칸입니다: {}", .0.label())]
    NotMaskable(RosterColumn),
}

/// 규칙(BR-P2~P7)을 지킨 명단 설정. 무엇을 넣고 무엇을 가릴지 정해져 있다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RosterSpec {
    kind: RosterKind,
    columns: Vec<RosterColumn>,
    masked: Vec<RosterColumn>,
    mask_char: MaskChar,
}

impl RosterSpec {
    /// 고른 것을 확인해 명단 설정을 만든다.
    ///
    /// 늘 넣는 칸과 늘 가리는 칸은 고르지 않아도 더한다. 칸은 [`RosterColumn::ALL`] 순서로 둔다.
    ///
    /// # Errors
    ///
    /// 그 종류에서 고를 수 없는 칸을 넣거나 가리겠다고 하면 [`RosterError`].
    pub fn new(choice: RosterChoice<'_>) -> Result<Self, RosterError> {
        let kind = choice.kind;
        if let Some(&column) = choice
            .include
            .iter()
            .find(|c| !kind.fixed_columns().contains(c) && !kind.optional_columns().contains(c))
        {
            return Err(RosterError::NotIncludable(column));
        }
        if let Some(&column) = choice.mask.iter().find(|c| {
            !kind.maskable_columns().contains(c) && !kind.always_masked_columns().contains(c)
        }) {
            return Err(RosterError::NotMaskable(column));
        }
        let columns: Vec<RosterColumn> = RosterColumn::ALL
            .into_iter()
            .filter(|c| kind.fixed_columns().contains(c) || choice.include.contains(c))
            .collect();
        let masked = columns
            .iter()
            .copied()
            .filter(|c| choice.mask.contains(c) || kind.always_masked_columns().contains(c))
            .collect();
        Ok(RosterSpec {
            kind,
            columns,
            masked,
            mask_char: choice.mask_char,
        })
    }

    /// 명단 종류.
    pub fn kind(&self) -> RosterKind {
        self.kind
    }

    /// 넣는 칸. [`RosterColumn::ALL`] 순서.
    pub fn columns(&self) -> &[RosterColumn] {
        &self.columns
    }

    /// 가리는 칸. [`RosterColumn::ALL`] 순서.
    pub fn masked(&self) -> &[RosterColumn] {
        &self.masked
    }

    /// 가림 글자.
    pub fn mask_char(&self) -> MaskChar {
        self.mask_char
    }

    /// `column`을 넣는지.
    pub fn includes(&self, column: RosterColumn) -> bool {
        self.columns.contains(&column)
    }

    /// `column`을 가리는지.
    pub fn is_masked(&self, column: RosterColumn) -> bool {
        self.masked.contains(&column)
    }
}

#[cfg(test)]
mod tests;
