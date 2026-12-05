//! 결과 명단(BR-P1~P13): 명단 종류, 넣을 칸, 가림. 목차, ADR 0025.
//!
//! 원본과 게시용 세 종류는 늘 넣는 칸과 넣을지 고르는 칸이 같다. 원본은 연락처와 생년월일도
//! 가릴지 고르고, 게시용은 넣으면 늘 가린다(BR-P5, BR-P6). 출석부는 이름만 늘 넣고 회원 칸
//! 넷을 고른다(BR-P12). 이 규칙은 [`RosterSpec::new`]가 지킨다.

mod column;
mod kind;
mod mask;
mod spec;

pub use column::RosterColumn;
pub use kind::RosterKind;
pub use mask::{MaskChar, mask_member_no, mask_name, mask_phone_number, masked_birth_date};
pub use spec::{RosterChoice, RosterError, RosterSpec};
