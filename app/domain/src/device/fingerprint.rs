//! 호스트 인증서의 지문(BR-K18).

use std::fmt;

use sha2::{Digest, Sha256};

use crate::shared::hex;

/// 호스트 인증서의 지문(BR-K18). 인증서의 SHA-256이고, 인증서가 다르면 지문도 다르다.
///
/// 글자로는 소문자 16진수 64자다. 비밀이 아니다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CertificateFingerprint([u8; 32]);

impl CertificateFingerprint {
    /// 인증서(DER 바이트)의 지문.
    pub fn of(certificate: &[u8]) -> Self {
        CertificateFingerprint(Sha256::digest(certificate).into())
    }

    /// 지문 바이트.
    pub(super) fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl fmt::Display for CertificateFingerprint {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        hex::write(&self.0, f)
    }
}

#[cfg(test)]
mod tests;
