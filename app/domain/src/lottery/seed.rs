//! 추첨의 난수 시드.

/// 추첨의 난수 시드. 기록에는 16자리 16진수 글자로 남긴다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LotterySeed(pub(super) u64);

impl LotterySeed {
    /// 숫자에서 시드를 만든다. 실제 추첨에서는 OS 난수를 넣는다.
    pub fn new(value: u64) -> Self {
        LotterySeed(value)
    }

    /// 기록에 남기는 글자. 예: `0123456789abcdef`
    pub fn to_hex(self) -> String {
        format!("{:016x}", self.0)
    }

    /// [`LotterySeed::to_hex`]의 글자에서 시드를 읽는다. 16자리 16진수가 아니면 `None`.
    pub fn from_hex(text: &str) -> Option<Self> {
        // from_str_radix는 앞의 `+`도 받아서 글자를 직접 확인한다
        if text.len() != 16 || !text.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return None;
        }
        u64::from_str_radix(text, 16).ok().map(LotterySeed)
    }
}

#[cfg(test)]
mod tests;
