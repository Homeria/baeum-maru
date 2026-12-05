//! 전화번호: 확인, 세 묶음 나누기, 하이픈 넣기. 회원 연락처와 강사 휴대전화가 같이 쓴다.

/// 연락처가 전화번호 모양이 아니다. 회원과 강사가 각자 오류로 바꿔 쓴다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("전화번호는 0으로 시작하는 숫자 9~11자리입니다")]
pub struct InvalidPhoneNumber;

/// 휴대폰이나 집 전화번호. 숫자만 저장한다(`01012345678`).
///
/// 0으로 시작하는 숫자 9~11자리다. 입력할 때 하이픈과 공백은 지운다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PhoneNumber(String);

impl PhoneNumber {
    /// 입력한 글자에서 연락처를 만든다.
    ///
    /// # Errors
    ///
    /// 전화번호 모양이 아니면 [`InvalidPhoneNumber`].
    ///
    /// # Examples
    ///
    /// ```
    /// use baeum_domain::PhoneNumber;
    ///
    /// let phone = PhoneNumber::parse("010-0000-0001").unwrap();
    /// assert_eq!(phone.as_str(), "01000000001");
    /// ```
    pub fn parse(input: &str) -> Result<Self, InvalidPhoneNumber> {
        let digits: String = input.chars().filter(|c| *c != '-' && *c != ' ').collect();
        let valid = digits.starts_with('0')
            && (9..=11).contains(&digits.len())
            && digits.chars().all(|c| c.is_ascii_digit());
        if valid {
            Ok(PhoneNumber(digits))
        } else {
            Err(InvalidPhoneNumber)
        }
    }

    /// 숫자만 있는 연락처.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 숫자만 있는 연락처를 세 묶음으로 나눈다. 예: `01012345678` → `010`, `1234`, `5678`
///
/// 서울(02)은 앞 묶음이 2자리, 나머지는 3자리다. 끝 묶음은 4자리다.
/// 이 모양이 아니면(숫자가 아니거나 7자리보다 짧음) `None`.
pub(crate) fn phone_groups(digits: &str) -> Option<(&str, &str, &str)> {
    if digits.len() < 7 || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let area = if digits.starts_with("02") { 2 } else { 3 };
    let (head, rest) = digits.split_at(area);
    let (middle, last) = rest.split_at(rest.len().checked_sub(4)?);
    if middle.is_empty() {
        return None;
    }
    Some((head, middle, last))
}

/// 숫자만 있는 연락처를 하이픈으로 나눠 보여 준다. 나눌 수 없으면 그대로.
///
/// # Examples
///
/// ```
/// use baeum_domain::format_phone_number;
///
/// assert_eq!(format_phone_number("01012345678"), "010-1234-5678");
/// assert_eq!(format_phone_number("021234567"), "02-123-4567");
/// ```
pub fn format_phone_number(digits: &str) -> String {
    match phone_groups(digits) {
        Some((head, middle, last)) => format!("{head}-{middle}-{last}"),
        None => digits.to_owned(),
    }
}

#[cfg(test)]
mod tests;
