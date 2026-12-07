use super::*;

#[test]
fn br_k18_other_certificate_has_other_fingerprint() {
    let fingerprint = CertificateFingerprint::of(b"certificate");

    assert_eq!(fingerprint, CertificateFingerprint::of(b"certificate"));
    assert_ne!(fingerprint, CertificateFingerprint::of(b"certificatf"));
}

#[test]
fn shown_as_sha256_hex() {
    // SHA-256 표준의 시험값
    assert_eq!(
        CertificateFingerprint::of(b"abc").to_string(),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
}
