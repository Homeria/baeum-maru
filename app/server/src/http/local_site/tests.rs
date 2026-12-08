use axum::http::HeaderValue;

use super::*;

fn headers(host: &'static str) -> HeaderMap {
    HeaderMap::from_iter([(header::HOST, HeaderValue::from_static(host))])
}

#[test]
fn accepts_names_of_this_pc() {
    for host in [
        "127.0.0.1:47800",
        "localhost:5173",
        "LOCALHOST",
        "127.0.0.1",
    ] {
        assert!(is_local(&headers(host)), "{host}");
    }
}

#[test]
fn refuses_names_of_other_sites() {
    for host in [
        "evil.example:47800",
        "127.0.0.1.evil.example:47800",
        "localhost.evil.example",
        "127.0.0.1@evil.example",
        "192.168.0.20:47800",
        "",
    ] {
        assert!(!is_local(&headers(host)), "{host}");
    }
    assert!(!is_local(&HeaderMap::new()));
}
