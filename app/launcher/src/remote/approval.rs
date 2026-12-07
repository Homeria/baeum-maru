//! 호스트에 기기 승인 요청하기(BR-K15, BR-K18, ADR 0029).
//!
//! 승인 번호는 실제로 만난 인증서로 계산해야 해서 화면이 아니라 앱이 요청한다.

use std::io;
use std::path::Path;
use std::time::Duration;

use baeum_domain::{ApprovalCode, ApprovalNonce, CertificateFingerprint};
use baeum_server::{DEVICE_HEADER, VERSION_HEADER, version};
use http_body_util::{BodyExt, Full, Limited};
use hyper::Request;
use hyper::body::Bytes;
use hyper::client::conn::http1::{self, SendRequest};
use hyper::header::{CONTENT_TYPE, HOST};
use hyper_util::rt::TokioIo;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::io::{AsyncRead, AsyncWrite};

use super::store::{Stored, read, save_failed, write};
use super::tunnel::Tunnel;

/// 요청을 모두 마칠 때까지 기다리는 시간.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

/// 읽을 응답의 가장 큰 크기. 아직 믿을 수 없는 호스트라 끝없이 받지 않는다.
const MAX_RESPONSE_BYTES: usize = 64 * 1024;

/// 승인을 요청하지 못했다.
#[derive(Debug)]
enum RequestError {
    /// 호스트가 받지 않았다. 호스트가 알려 준, 화면에 보여 줄 문장.
    Refused(String),
    /// 호스트와 주고받지 못했다.
    Failed(io::Error),
}

impl RequestError {
    fn failed(error: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> Self {
        RequestError::Failed(io::Error::other(error))
    }

    /// 화면에 보여 줄 문장.
    fn into_message(self) -> String {
        match self {
            RequestError::Refused(message) => message,
            RequestError::Failed(error) => {
                tracing::warn!(%error, "승인을 요청하지 못했습니다");
                "호스트에 승인을 요청하지 못했습니다. 호스트 PC가 켜져 있는지 확인해 주세요"
                    .to_owned()
            }
        }
    }
}

/// 요청하고 얻은 것.
// 기기 증표가 담겨 Debug를 만들지 않는다
struct Requested {
    token: String,
    code: ApprovalCode,
}

/// 통로가 이어진 호스트에 `name`으로 승인을 요청하고, 증표와 번호와 인증서 지문을 기억한다.
///
/// # Errors
///
/// 호스트가 받지 않거나, 닿지 않거나, 저장하지 못하면 화면에 보여 줄 문장.
pub(crate) async fn request_approval(
    tunnel: &Tunnel,
    data_dir: &Path,
    name: &str,
) -> Result<(), String> {
    let requesting = async {
        let (stream, certificate) = tunnel.host_stream().await.map_err(RequestError::Failed)?;
        let requested = exchange(stream, certificate, name).await?;
        Ok((requested, certificate))
    };
    let (requested, certificate) = tokio::time::timeout(REQUEST_TIMEOUT, requesting)
        .await
        .map_err(RequestError::failed)
        .flatten()
        .map_err(RequestError::into_message)?;
    let stored = Stored {
        device_token: Some(requested.token),
        approval_code: Some(requested.code.as_str().to_owned()),
        certificate_fingerprint: Some(certificate.to_string()),
        ..read(data_dir)
    };
    write(data_dir, &stored).map_err(save_failed)
}

/// 인증서가 `certificate`인 호스트와의 연결 `stream`에서 난수를 주고받아 승인 번호를 정한다.
async fn exchange<S>(
    stream: S,
    certificate: CertificateFingerprint,
    name: &str,
) -> Result<Requested, RequestError>
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let mut random = [0; 32];
    getrandom::fill(&mut random).map_err(RequestError::failed)?;
    let nonce = ApprovalNonce::from_random(random);

    let (mut sender, connection) = http1::handshake(TokioIo::new(stream))
        .await
        .map_err(RequestError::failed)?;
    // 실제로 보내고 받는 일. sender가 사라지면 끝난다
    tokio::spawn(connection);

    let body = json!({ "name": name, "commitment": nonce.commitment().to_string() });
    let answer = post(&mut sender, "/api/approval/start", None, &body).await?;
    let Started { token, host_nonce } =
        serde_json::from_slice(&answer).map_err(RequestError::failed)?;
    let host_nonce = ApprovalNonce::parse(&host_nonce).map_err(RequestError::failed)?;

    // 호스트의 난수를 받은 뒤에만 밝힌다 (ADR 0029)
    let body = json!({ "nonce": nonce.to_string() });
    post(&mut sender, "/api/approval/reveal", Some(&token), &body).await?;
    Ok(Requested {
        token,
        code: ApprovalCode::agree(certificate, nonce, host_nonce),
    })
}

/// `/api/approval/start` 응답에서 쓰는 칸.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Started {
    token: String,
    host_nonce: String,
}

/// 오류 응답에서 쓰는 칸.
#[derive(Deserialize)]
struct Refusal {
    message: String,
    #[serde(default)]
    fields: Vec<RefusedField>,
}

#[derive(Deserialize)]
struct RefusedField {
    message: String,
}

/// JSON을 보내고 성공한 응답의 본문을 돌려준다.
async fn post(
    sender: &mut SendRequest<Full<Bytes>>,
    path: &str,
    device_token: Option<&str>,
    body: &Value,
) -> Result<Bytes, RequestError> {
    let mut request = Request::post(path)
        .header(HOST, "baeum-maru")
        .header(CONTENT_TYPE, "application/json")
        .header(VERSION_HEADER, version::CURRENT);
    if let Some(token) = device_token {
        request = request.header(DEVICE_HEADER, token);
    }
    let request = request
        .body(Full::new(Bytes::from(body.to_string())))
        .map_err(RequestError::failed)?;

    sender.ready().await.map_err(RequestError::failed)?;
    let response = sender
        .send_request(request)
        .await
        .map_err(RequestError::failed)?;
    let status = response.status();
    let body = Limited::new(response.into_body(), MAX_RESPONSE_BYTES)
        .collect()
        .await
        .map_err(RequestError::failed)?
        .to_bytes();
    if status.is_success() {
        return Ok(body);
    }
    let refusal: Refusal = serde_json::from_slice(&body).map_err(RequestError::failed)?;
    // 이름 칸이 틀렸으면 그 칸의 문장이 더 자세하다
    let field = refusal.fields.into_iter().next();
    Err(RequestError::Refused(
        field.map_or(refusal.message, |field| field.message),
    ))
}

#[cfg(test)]
mod tests;
