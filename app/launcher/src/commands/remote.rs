//! 접속 모드(ADR 0021)의 앱 명령: 호스트 주소, 기기 증표, 이어진 호스트 기억하기.
//! 본체는 [`crate::remote`].

use std::path::Path;

use baeum_domain::HostCheck;
use serde::Serialize;
use tauri::State;
use ts_rs::TS;

use baeum_server::run_mode::{RunMode, RunModeState};

use crate::remote::{
    HostConnection, Stored, Tunnel, compare, computer_name, forgotten, normalize_address, read,
    remember, request_approval, save_failed, seen_host, write,
};

/// `remote_settings` 명령의 응답.
#[derive(Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct RemoteSettingsResponse {
    /// 기억한 호스트 주소. 아직 넣지 않았으면 `null`.
    pub host_address: Option<String>,
    /// 승인을 요청하며 받은 기기 증표. 없으면 `null`.
    pub device_token: Option<String>,
    /// 기다리는 요청의 승인 번호. 없으면 `null`.
    pub approval_code: Option<String>,
    /// 승인 요청에 미리 채울 이 PC의 이름. 찾지 못하면 `null`.
    pub computer_name: Option<String>,
    /// 한 번이라도 승인받아 호스트에 이어졌는지. 그 전이면 PIN 없이 호스트로 되돌린다(BR-K17).
    pub approved_once: bool,
}

/// 접속 모드일 때만 데이터 폴더를 준다.
fn remote_data_dir(state: &RunModeState) -> Result<&Path, String> {
    if state.mode() == Some(RunMode::Remote) {
        Ok(state.data_dir())
    } else {
        Err("다른 PC에 접속하는 모드가 아닙니다".to_owned())
    }
}

/// 접속 모드에서 기억한 것.
///
/// # Errors
///
/// 접속 모드가 아니면 화면에 보여 줄 문장.
#[tauri::command]
pub fn remote_settings(state: State<'_, RunModeState>) -> Result<RemoteSettingsResponse, String> {
    let stored = read(remote_data_dir(&state)?);
    Ok(RemoteSettingsResponse {
        host_address: stored.host_address,
        device_token: stored.device_token,
        approval_code: stored.approval_code,
        computer_name: computer_name(),
        approved_once: stored.approved_once,
    })
}

/// 호스트 주소를 다듬어 기억하고, 기억한 주소를 돌려준다. 기기 증표는 그대로 둔다.
///
/// 호스트 PC의 주소만 바뀐 경우가 많아서다. 다른 호스트라면 그 호스트가 증표를 받지 않고,
/// 화면이 다시 승인을 요청한다.
///
/// # Errors
///
/// 주소 모양이 틀렸거나 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub fn save_host_address(state: State<'_, RunModeState>, address: &str) -> Result<String, String> {
    let data_dir = remote_data_dir(&state)?;
    let address = normalize_address(address)?;
    let stored = Stored {
        host_address: Some(address.clone()),
        ..read(data_dir)
    };
    write(data_dir, &stored).map_err(save_failed)?;
    Ok(address)
}

/// 호스트에 이어 본 결과.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum HostConnectionResponse {
    /// 이어졌다. 이 PC의 47800으로 요청하면 호스트로 간다.
    Connected,
    /// 호스트에 닿지 않는다.
    Unreachable,
    /// 승인받은 호스트가 아니다(BR-K18). 붙으려면 `forget_host` 뒤 다시 승인받는다.
    OtherCertificate,
}

impl From<HostConnection> for HostConnectionResponse {
    fn from(connection: HostConnection) -> Self {
        match connection {
            HostConnection::Connected => HostConnectionResponse::Connected,
            HostConnection::Unreachable => HostConnectionResponse::Unreachable,
            HostConnection::OtherCertificate => HostConnectionResponse::OtherCertificate,
        }
    }
}

/// 기억한 주소의 호스트에 암호화 통로를 잇는다(BR-K18). 앱을 켰을 때와 주소를 바꿨을 때 부른다.
///
/// # Errors
///
/// 접속 모드가 아니거나, 주소를 아직 넣지 않았거나, 통로를 열지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub async fn connect_host(
    state: State<'_, RunModeState>,
    tunnel: State<'_, Tunnel>,
) -> Result<HostConnectionResponse, String> {
    let stored = read(remote_data_dir(&state)?);
    let address = stored
        .host_address
        .ok_or("호스트 주소를 먼저 넣어 주세요")?;
    let approved = stored.certificate_fingerprint.as_deref();
    tunnel
        .connect(address, approved)
        .await
        .map(HostConnectionResponse::from)
        .map_err(|error| {
            tracing::error!(%error, "통로를 열지 못했습니다");
            format!(
                "이 PC에서 통신할 준비를 하지 못했습니다. 다른 프로그램이 포트 {}을 쓰고 있을 수 있습니다",
                baeum_server::PORT
            )
        })
}

/// 이어진 호스트에 이 PC의 승인을 요청한다(BR-K15, BR-K18). `connect_host` 뒤에 부른다.
///
/// 기기 증표와 승인 번호, 호스트의 인증서를 기억한다. 화면은 `remote_settings`로 다시 읽는다.
///
/// # Errors
///
/// 접속 모드가 아니거나, 호스트가 받지 않거나, 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub async fn request_device_approval(
    state: State<'_, RunModeState>,
    tunnel: State<'_, Tunnel>,
    name: String,
) -> Result<(), String> {
    request_approval(&tunnel, remote_data_dir(&state)?, &name).await
}

/// 승인을 요청하며 받은 기기 증표와 승인 번호를 기억한다.
///
/// # Errors
///
/// 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub fn save_device_request(
    state: State<'_, RunModeState>,
    token: String,
    code: String,
) -> Result<(), String> {
    let data_dir = remote_data_dir(&state)?;
    let stored = Stored {
        device_token: Some(token),
        approval_code: Some(code),
        ..read(data_dir)
    };
    write(data_dir, &stored).map_err(save_failed)
}

/// 기기 증표와 승인 번호, 호스트의 인증서 지문을 버린다. 거절·만료되었거나 승인을 취소당했을 때.
///
/// # Errors
///
/// 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub fn clear_device_request(state: State<'_, RunModeState>) -> Result<(), String> {
    let data_dir = remote_data_dir(&state)?;
    let stored = Stored {
        device_token: None,
        approval_code: None,
        certificate_fingerprint: None,
        ..read(data_dir)
    };
    write(data_dir, &stored).map_err(save_failed)
}

/// 승인받아 호스트에 이어졌다고 기억한다. 이 뒤로는 호스트로 바꿀 때 관리자 PIN이 필요하다.
///
/// # Errors
///
/// 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub fn remember_approved(state: State<'_, RunModeState>) -> Result<(), String> {
    let data_dir = remote_data_dir(&state)?;
    let stored = read(data_dir);
    if stored.approved_once {
        return Ok(());
    }
    let stored = Stored {
        approved_once: true,
        ..stored
    };
    write(data_dir, &stored).map_err(save_failed)
}

/// 기억한 호스트와 만난 호스트를 견준 결과(BR-H5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum HostCheckResponse {
    /// 아직 이어진 호스트가 없다.
    First,
    Same,
    /// 넘겨받은 새 호스트다.
    Newer,
    /// 넘기기 전 옛 호스트다. 붙지 않는다.
    Older,
    /// 다른 데이터의 호스트다. 붙지 않는다.
    OtherBundle,
}

impl From<HostCheck> for HostCheckResponse {
    fn from(check: HostCheck) -> Self {
        match check {
            HostCheck::First => HostCheckResponse::First,
            HostCheck::Same => HostCheckResponse::Same,
            HostCheck::Newer => HostCheckResponse::Newer,
            HostCheck::Older => HostCheckResponse::Older,
            HostCheck::OtherBundle => HostCheckResponse::OtherBundle,
        }
    }
}

/// 기억한 호스트와 기기 증표를 버린다. 다른 데이터의 호스트에 새로 승인받아 붙을 때 쓴다(BR-H5).
///
/// 호스트 PC를 백업 없이 새로 설치하면 묶음 ID가 바뀐다. 그 호스트의 관리자가 다시 승인해야
/// 붙으니 엉뚱한 호스트에 실수로 붙지는 않는다.
///
/// # Errors
///
/// 접속 모드가 아니거나 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub fn forget_host(state: State<'_, RunModeState>) -> Result<(), String> {
    let data_dir = remote_data_dir(&state)?;
    write(data_dir, &forgotten(read(data_dir))).map_err(save_failed)
}

/// 만난 호스트를 기억한 호스트와 견준다(BR-H5). 기억하지는 않는다.
///
/// 승인받기 전에는 기억하지 않는다. 처음 넣은 주소가 엉뚱한 호스트였다면 맞는 호스트까지
/// 막게 되기 때문이다.
///
/// # Errors
///
/// 접속 모드가 아니거나 묶음 ID 형식이 틀리면 화면에 보여 줄 문장.
#[tauri::command]
pub fn check_host_identity(
    state: State<'_, RunModeState>,
    bundle_id: &str,
    generation: u32,
) -> Result<HostCheckResponse, String> {
    let stored = read(remote_data_dir(&state)?);
    Ok(compare(&stored, seen_host(bundle_id, generation)?).into())
}

/// 승인받아 이어진 호스트를 기억한다(BR-H5). 넘겨받은 새 호스트면 새 세대를 기억한다.
///
/// # Errors
///
/// 접속 모드가 아니거나, 붙지 않을 호스트거나, 저장하지 못하면 화면에 보여 줄 문장.
#[tauri::command]
pub fn remember_host_identity(
    state: State<'_, RunModeState>,
    bundle_id: &str,
    generation: u32,
) -> Result<(), String> {
    remember(remote_data_dir(&state)?, seen_host(bundle_id, generation)?)
}
