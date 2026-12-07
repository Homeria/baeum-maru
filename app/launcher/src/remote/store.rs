//! 접속 설정 파일(`remote.json`) 읽기와 쓰기.

use std::io;
use std::path::Path;

use baeum_domain::{DataBundleId, HostIdentity};
use serde::{Deserialize, Serialize};

/// 데이터 폴더 안의 파일 이름.
pub(super) const FILE: &str = "remote.json";

/// 파일에 적는 모양.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Stored {
    pub(crate) host_address: Option<String>,
    /// 승인을 요청하며 받은 기기 증표. 허락받기 전에도 둔다(다시 켜도 기다리던 요청을 이어 본다).
    pub(crate) device_token: Option<String>,
    /// 그 요청의 승인 번호. 기다리는 동안 다시 보여 주려고 둔다.
    pub(crate) approval_code: Option<String>,
    /// 한 번이라도 승인받아 호스트에 이어졌는지. 그 전이면 PIN 없이 호스트로 되돌릴 수 있다(BR-K17).
    #[serde(default)]
    pub(crate) approved_once: bool,
    /// 승인받아 이어진 호스트. 이 칸이 생기기 전 파일이면 없고, 다음에 이어질 때 채운다.
    #[serde(default)]
    pub(crate) host: Option<StoredHost>,
    /// 기기 증표를 준 호스트의 인증서 지문(BR-K18). 증표와 함께 기억하고 함께 버린다. 있으면 이
    /// 호스트에만 붙는다.
    #[serde(default)]
    pub(crate) certificate_fingerprint: Option<String>,
}

/// 파일에 적는 호스트 묶음 ID와 세대 번호.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StoredHost {
    bundle_id: String,
    generation: u32,
}

impl StoredHost {
    /// 만난 호스트를 파일에 적을 모양으로 바꾼다.
    pub(crate) fn new(identity: HostIdentity) -> Self {
        StoredHost {
            bundle_id: identity.bundle_id.to_string(),
            generation: identity.generation,
        }
    }

    /// 형식이 틀리면 `None`. 처음 이어지는 것처럼 다룬다.
    pub(crate) fn identity(&self) -> Option<HostIdentity> {
        Some(HostIdentity {
            bundle_id: DataBundleId::parse(&self.bundle_id).ok()?,
            generation: self.generation,
        })
    }
}

/// 파일을 읽는다. 없거나 망가졌으면 아무것도 기억하지 않은 것으로 본다.
///
/// 어느 호스트의 것인지 모르는 기기 증표는 버린다(BR-K18). 암호화하기 전에 승인받은 PC에 남아 있다.
pub(crate) fn read(data_dir: &Path) -> Stored {
    let stored = read_file(data_dir);
    if stored.certificate_fingerprint.is_some() {
        return stored;
    }
    Stored {
        device_token: None,
        approval_code: None,
        ..stored
    }
}

fn read_file(data_dir: &Path) -> Stored {
    match std::fs::read(data_dir.join(FILE)) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|error| {
            tracing::warn!(%error, "접속 설정 파일을 읽지 못했습니다");
            Stored::default()
        }),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Stored::default(),
        Err(error) => {
            tracing::warn!(%error, "접속 설정 파일을 열지 못했습니다");
            Stored::default()
        }
    }
}

/// 파일에 쓴다.
pub(crate) fn write(data_dir: &Path, stored: &Stored) -> io::Result<()> {
    std::fs::create_dir_all(data_dir)?;
    let text = serde_json::to_vec(stored).map_err(io::Error::other)?;
    std::fs::write(data_dir.join(FILE), text)
}

/// 쓰지 못한 까닭을 로그에 남기고 화면에 보여 줄 문장을 돌려준다.
pub(crate) fn save_failed(error: io::Error) -> String {
    tracing::error!(%error, "접속 설정을 저장하지 못했습니다");
    "접속 설정을 저장하지 못했습니다. 데이터 폴더를 쓸 수 있는지 확인해 주세요".to_owned()
}

#[cfg(test)]
mod tests;
