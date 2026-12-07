//! 승인 번호를 호스트 인증서와 묶기(BR-K15, BR-K18, ADR 0029).
//!
//! 접속하는 PC가 난수의 봉인을 먼저 보내고, 호스트의 난수를 받은 뒤에 자기 난수를 밝힌다. 서로 값을
//! 바꿀 수 없게 된 뒤에 번호가 정해지므로, 중간에 낀 PC가 양쪽 번호를 같게 맞출 수 없다.

use std::fmt;

use sha2::{Digest, Sha256};

use super::{ApprovalCode, CertificateFingerprint};
use crate::shared::hex;

/// 해시를 다른 쓰임과 섞이지 않게 앞에 붙이는 글자.
const COMMITMENT_LABEL: &[u8] = b"baeum-maru approval commitment v1";
const CODE_LABEL: &[u8] = b"baeum-maru approval code v1";

/// 16진수 64자가 아니다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("승인 요청 값이 올바르지 않습니다")]
pub struct ApprovalExchangeError;

/// 승인 번호를 정할 때 두 PC가 하나씩 내는 난수 32바이트.
// 밝히기 전에는 비밀이라 Debug를 만들지 않는다
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct ApprovalNonce([u8; 32]);

impl ApprovalNonce {
    /// 운영체제의 난수에서 만든다.
    pub fn from_random(random: [u8; 32]) -> Self {
        ApprovalNonce(random)
    }

    /// 소문자 16진수 64자를 읽는다.
    ///
    /// # Errors
    ///
    /// 모양이 틀리면 [`ApprovalExchangeError`].
    pub fn parse(text: &str) -> Result<Self, ApprovalExchangeError> {
        hex::parse(text)
            .map(ApprovalNonce)
            .ok_or(ApprovalExchangeError)
    }

    /// 이 난수의 봉인.
    pub fn commitment(&self) -> ApprovalCommitment {
        let digest = Sha256::new()
            .chain_update(COMMITMENT_LABEL)
            .chain_update(self.0)
            .finalize();
        ApprovalCommitment(digest.into())
    }
}

impl fmt::Display for ApprovalNonce {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        hex::write(&self.0, f)
    }
}

/// 난수의 봉인. 난수를 알려 주지 않으면서, 나중에 다른 난수로 바꾸지 못하게 한다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ApprovalCommitment([u8; 32]);

impl ApprovalCommitment {
    /// 소문자 16진수 64자를 읽는다.
    ///
    /// # Errors
    ///
    /// 모양이 틀리면 [`ApprovalExchangeError`].
    pub fn parse(text: &str) -> Result<Self, ApprovalExchangeError> {
        hex::parse(text)
            .map(ApprovalCommitment)
            .ok_or(ApprovalExchangeError)
    }
}

impl fmt::Display for ApprovalCommitment {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        hex::write(&self.0, f)
    }
}

impl ApprovalCode {
    /// 두 난수와 인증서 지문에서 승인 번호를 정한다.
    ///
    /// 접속하는 PC는 만난 인증서의 지문을, 호스트는 자기 인증서의 지문을 넣는다. 중간에 다른 PC가
    /// 끼면 지문이 달라 번호도 다르다.
    pub fn agree(
        certificate: CertificateFingerprint,
        device: ApprovalNonce,
        host: ApprovalNonce,
    ) -> Self {
        let digest: [u8; 32] = Sha256::new()
            .chain_update(CODE_LABEL)
            .chain_update(certificate.as_bytes())
            .chain_update(device.0)
            .chain_update(host.0)
            .finalize()
            .into();
        let [a, b, c, d, ..] = digest;
        ApprovalCode::from_random(u32::from_be_bytes([a, b, c, d]))
    }
}

#[cfg(test)]
mod tests;
