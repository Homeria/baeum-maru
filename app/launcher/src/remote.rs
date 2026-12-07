//! 접속 모드(ADR 0021)에서 이 PC가 기억하는 것과 그 규칙. Tauri를 모른다.
//!
//! 호스트 주소(ADR 0004), 기기 증표(BR-K16), 승인받아 이어진 호스트의 데이터 묶음 ID와 세대
//! 번호(BR-H5), 인증서 지문(BR-K18)을 데이터 폴더의 파일 하나에 둔다. 기기 증표는 비밀이라 로그에
//! 남기지 않는다.
//! 화면은 [`crate::commands::remote`]의 앱 명령으로 읽고 바꾼다.

mod address;
mod approval;
mod computer;
mod host;
mod store;
mod tls;
mod tunnel;

pub(crate) use address::normalize_address;
pub(crate) use approval::request_approval;
pub(crate) use computer::computer_name;
pub(crate) use host::{compare, forgotten, remember, seen_host};
pub(crate) use store::{Stored, read, save_failed, write};
pub(crate) use tunnel::{HostConnection, Tunnel};
