//! 기억한 호스트와 만난 호스트 견주기(BR-H5).

use std::path::Path;

use baeum_domain::{DataBundleId, HostCheck, HostIdentity, check_host};

use super::store::{Stored, StoredHost, read, save_failed, write};

/// 호스트가 `/api/version`으로 알려 준 값을 읽는다.
///
/// # Errors
///
/// 묶음 ID 형식이 틀리면 화면에 보여 줄 문장.
pub(crate) fn seen_host(bundle_id: &str, generation: u32) -> Result<HostIdentity, String> {
    let bundle_id = DataBundleId::parse(bundle_id)
        .map_err(|_| "호스트가 알려 준 데이터 묶음 ID가 올바르지 않습니다".to_owned())?;
    Ok(HostIdentity {
        bundle_id,
        generation,
    })
}

/// 기억한 호스트와 견준다.
pub(crate) fn compare(stored: &Stored, seen: HostIdentity) -> HostCheck {
    let remembered = stored.host.as_ref().and_then(StoredHost::identity);
    check_host(remembered, seen)
}

/// 승인받아 이어진 호스트를 기억한다. 넘겨받은 새 호스트면 새 세대를 기억한다.
///
/// # Errors
///
/// 붙지 않을 호스트거나 저장하지 못하면 화면에 보여 줄 문장.
pub(crate) fn remember(data_dir: &Path, seen: HostIdentity) -> Result<(), String> {
    let stored = read(data_dir);
    match compare(&stored, seen) {
        HostCheck::Same => return Ok(()),
        check if !check.can_connect() => {
            return Err("이 호스트에는 붙을 수 없습니다".to_owned());
        }
        _ => {}
    }
    let stored = Stored {
        host: Some(StoredHost::new(seen)),
        ..stored
    };
    write(data_dir, &stored).map_err(save_failed)
}

/// 호스트와 그 인증서 지문, 기기 증표만 비운다. 주소와 승인받은 적 있다는 것은 둔다.
pub(crate) fn forgotten(stored: Stored) -> Stored {
    Stored {
        host: None,
        device_token: None,
        approval_code: None,
        certificate_fingerprint: None,
        ..stored
    }
}

#[cfg(test)]
mod tests;
