use super::*;

#[test]
fn br_k18_other_pcs_reach_only_encrypted_port() {
    assert!(HTTP_ADDR.ip().is_loopback());
    assert!(TLS_ADDR.ip().is_unspecified());
}
