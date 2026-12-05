//! 데이터 묶음 ID(BR-H4).

use std::fmt;

/// 한 기관 데이터의 고유 번호(BR-H4). 무작위 16바이트이고, 넘겨도 바뀌지 않는다.
///
/// 글자로는 소문자 16진수 32자다. 개인정보가 아니라서 승인 전 버전 확인에도 알려 준다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct DataBundleId([u8; 16]);

/// 묶음 ID 글자가 소문자 16진수 32자가 아니다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("데이터 묶음 ID는 소문자 16진수 32자입니다")]
pub struct DataBundleIdError;

impl DataBundleId {
    /// 바이트에서 만든다. 새 묶음 ID는 DB가 무작위로 정한다.
    pub fn from_bytes(bytes: [u8; 16]) -> Self {
        DataBundleId(bytes)
    }

    /// 소문자 16진수 32자를 읽는다.
    ///
    /// # Errors
    ///
    /// 길이가 다르거나 소문자 16진수가 아닌 글자가 있으면 [`DataBundleIdError`].
    pub fn parse(text: &str) -> Result<Self, DataBundleIdError> {
        let (pairs, []) = text.as_bytes().as_chunks::<2>() else {
            return Err(DataBundleIdError);
        };
        if pairs.len() != 16 {
            return Err(DataBundleIdError);
        }
        let mut bytes = [0u8; 16];
        for (byte, pair) in bytes.iter_mut().zip(pairs) {
            *byte = (hex_digit(pair[0])? << 4) | hex_digit(pair[1])?;
        }
        Ok(DataBundleId(bytes))
    }
}

/// 소문자 16진수 한 글자의 값.
fn hex_digit(digit: u8) -> Result<u8, DataBundleIdError> {
    match digit {
        b'0'..=b'9' => Ok(digit - b'0'),
        b'a'..=b'f' => Ok(digit - b'a' + 10),
        _ => Err(DataBundleIdError),
    }
}

impl fmt::Display for DataBundleId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for byte in self.0 {
            write!(f, "{byte:02x}")?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests;
