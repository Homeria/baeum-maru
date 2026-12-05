//! 추첨(BR-S6, BR-S7)과 추첨 방식(ADR 0016). 목차, ADR 0025.
//!
//! 시드를 받아 신청의 순서를 정하는 순수한 계산만 둔다. 시드를 만드는 일(OS 난수)과
//! 기록은 앱 쪽이 한다. 같은 대상, 시드, 버전이면 언제나 같은 결과다(BR-L2).
//!
//! 우선 배정은 자리 보장(BR-S3~S5)만 있다. 대기 인원 상한(BR-S9)은 아직 없다.

mod allocation;
mod draw;
mod seed;
mod shuffle;
mod version;

pub use allocation::{Allocation, OverCapacity, allocate};
pub use draw::{LotteryDraw, draw_lottery};
pub use seed::LotterySeed;
pub use version::LotteryVersion;
