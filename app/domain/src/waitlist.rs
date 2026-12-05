//! 포기 뒤의 빈자리, 대기자 연락할 차례, 잘못 처리 바로잡기, 추가 신청(BR-C3, BR-W1~W8, BR-X2) (목차, ADR 0025).

mod contact;
mod seats;
mod withdrawal;

pub use contact::{ContactResult, Waiting, contact_turns};
pub use seats::{AdditionalOutcome, additional_outcome, open_seats};
pub use withdrawal::WithdrawnFrom;
