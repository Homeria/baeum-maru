//! 직원이 넣은 호스트 주소 다듬기(ADR 0004).

/// 주소의 가장 긴 글자 수 (DNS 이름의 한도).
const MAX_ADDRESS_CHARS: usize = 253;

/// 직원이 넣은 호스트 주소를 다듬는다. 포트는 47800 고정이라 받지 않는다(ADR 0004).
///
/// `http://`, 끝의 `/`, `:47800`은 떼어 준다. 화면에 보이는 주소를 그대로 옮겨 적어도 되게.
///
/// # Errors
///
/// 비었거나, 주소에 쓸 수 없는 글자가 있으면 화면에 보여 줄 문장.
pub(crate) fn normalize_address(input: &str) -> Result<String, String> {
    let address = input.trim();
    let address = address.strip_prefix("http://").unwrap_or(address);
    let address = address.trim_end_matches('/');
    let address = address.strip_suffix(":47800").unwrap_or(address);
    if address.is_empty() {
        return Err("호스트 주소를 넣어 주세요".to_owned());
    }
    let usable = address.len() <= MAX_ADDRESS_CHARS
        && address
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-');
    if usable {
        Ok(address.to_owned())
    } else {
        Err("주소는 192.168.0.12처럼 숫자와 점으로 넣어 주세요".to_owned())
    }
}

#[cfg(test)]
mod tests;
