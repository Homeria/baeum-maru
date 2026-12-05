//! 회원 정보 항목과 형식 확인 (목차, ADR 0025).

mod error;
mod member_no;
mod name;
mod new_member;

pub use error::MemberError;
pub use member_no::MemberNo;
pub use name::MemberName;
pub use new_member::{Gender, MemberInput, NewMember};
