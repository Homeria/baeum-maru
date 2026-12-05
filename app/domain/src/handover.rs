//! 호스트 넘기기의 데이터 묶음 ID와 세대 번호(BR-H4, BR-H5) (목차, ADR 0025).

mod bundle_id;
mod host_check;

pub use bundle_id::{DataBundleId, DataBundleIdError};
pub use host_check::{HostCheck, HostIdentity, check_host};
