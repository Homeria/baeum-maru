//! 다른 웹사이트의 요청 막기.
//!
//! 이 PC의 브라우저로 연 악성 사이트는 자기 도메인이 127.0.0.1을 가리키게 바꿔(DNS 리바인딩)
//! 이 서버에 요청할 수 있다. 브라우저가 같은 사이트로 알아서 CORS로는 막지 못한다. 그래도
//! `Host` 머리글에는 그 도메인이 남으므로 그것으로 가려낸다.

use axum::extract::Request;
use axum::http::uri::Authority;
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::Next;
use axum::response::Response;

/// 이 PC를 가리키는 이름. 화면은 앞의 것, 개발 모드의 Vite는 뒤의 것으로 보낸다.
const LOCAL_NAMES: [&str; 2] = ["127.0.0.1", "localhost"];

/// 이 PC의 이름으로 온 요청만 다음으로 넘긴다. 이 PC의 화면만 붙는 포트에 붙인다.
///
/// # Errors
///
/// 다른 이름으로 왔거나 `Host` 머리글이 없으면 421(Misdirected Request). 앱의 화면은 받을 일이
/// 없어 본문을 두지 않는다.
pub async fn require_local_site(request: Request, next: Next) -> Result<Response, StatusCode> {
    if is_local(request.headers()) {
        Ok(next.run(request).await)
    } else {
        tracing::warn!("다른 이름으로 온 요청을 거절했습니다");
        Err(StatusCode::MISDIRECTED_REQUEST)
    }
}

/// 포트는 보지 않는다. 개발 모드의 Vite는 자기 포트(5173)를 싣는다.
fn is_local(headers: &HeaderMap) -> bool {
    headers
        .get(header::HOST)
        .and_then(|value| Authority::try_from(value.as_bytes()).ok())
        .is_some_and(|authority| {
            LOCAL_NAMES
                .iter()
                .any(|name| authority.host().eq_ignore_ascii_case(name))
        })
}

#[cfg(test)]
mod tests;
