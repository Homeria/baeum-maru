use super::*;

fn nonce(byte: u8) -> ApprovalNonce {
    ApprovalNonce::from_random([byte; 32])
}

fn code(certificate: &[u8], device: u8, host: u8) -> ApprovalCode {
    ApprovalCode::agree(
        CertificateFingerprint::of(certificate),
        nonce(device),
        nonce(host),
    )
}

#[test]
fn br_k18_same_certificate_and_nonces_give_same_code() {
    assert_eq!(code(b"host", 1, 2), code(b"host", 1, 2));
    assert_eq!(code(b"host", 1, 2).as_str().len(), ApprovalCode::DIGITS);
}

#[test]
fn br_k18_code_changes_with_certificate_and_each_nonce() {
    let agreed = code(b"host", 1, 2);

    assert_ne!(code(b"fake", 1, 2), agreed);
    assert_ne!(code(b"host", 3, 2), agreed);
    assert_ne!(code(b"host", 1, 3), agreed);
    // 누가 낸 난수인지도 구분한다
    assert_ne!(code(b"host", 2, 1), agreed);
}

#[test]
fn br_k18_commitment_fits_only_its_nonce() {
    assert_eq!(nonce(1).commitment(), nonce(1).commitment());
    assert_ne!(nonce(1).commitment(), nonce(2).commitment());
}

#[test]
fn nonce_and_commitment_read_back_from_text() {
    let text = nonce(0xab).to_string();
    assert_eq!(text, "ab".repeat(32));
    assert!(ApprovalNonce::parse(&text) == Ok(nonce(0xab)));
    let commitment = nonce(1).commitment();
    assert_eq!(
        ApprovalCommitment::parse(&commitment.to_string()),
        Ok(commitment)
    );

    assert!(ApprovalNonce::parse("ab").is_err());
    assert!(ApprovalCommitment::parse("ab").is_err());
}
