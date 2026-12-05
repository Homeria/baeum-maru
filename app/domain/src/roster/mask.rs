//! 가림(BR-P7): 가림 글자와 칸마다 가리는 방식.

use crate::shared::phone_groups;

/// 가린 자리에 넣는 글자(BR-P7).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MaskChar {
    /// `○`. 처음 값.
    Circle,
    /// `*`.
    Asterisk,
    /// `X`.
    X,
}

impl MaskChar {
    /// 모든 가림 글자. 화면 순서.
    pub const ALL: [MaskChar; 3] = [MaskChar::Circle, MaskChar::Asterisk, MaskChar::X];

    /// DB에 쓰는 이름. 예: `circle`
    pub fn code(self) -> &'static str {
        match self {
            MaskChar::Circle => "circle",
            MaskChar::Asterisk => "asterisk",
            MaskChar::X => "x",
        }
    }

    /// 실제로 넣는 글자.
    pub fn as_char(self) -> char {
        match self {
            MaskChar::Circle => '○',
            MaskChar::Asterisk => '*',
            MaskChar::X => 'X',
        }
    }
}

/// 이름을 가린다(BR-P7). 첫 글자와 끝 글자를 남기고, 두 글자면 끝 글자를 가린다.
///
/// # Examples
///
/// ```
/// use baeum_domain::{MaskChar, mask_name};
///
/// assert_eq!(mask_name("홍길동", MaskChar::Circle), "홍○동");
/// assert_eq!(mask_name("김철", MaskChar::Asterisk), "김*");
/// ```
pub fn mask_name(name: &str, mask: MaskChar) -> String {
    let chars: Vec<char> = name.chars().collect();
    match chars.as_slice() {
        [] | [_] => name.to_owned(),
        [first, _] => [*first, mask.as_char()].iter().collect(),
        [first, middle @ .., last] => std::iter::once(*first)
            .chain(middle.iter().map(|_| mask.as_char()))
            .chain(std::iter::once(*last))
            .collect(),
    }
}

/// 회원번호를 가린다(BR-P7). 숫자만 세어 앞 2개와 끝 2개를 남기고 사이를 가린다.
/// 숫자가 4개 이하면 끝 2개를 가린다. 숫자가 아닌 글자는 그대로 둔다.
///
/// # Examples
///
/// ```
/// use baeum_domain::{MaskChar, mask_member_no};
///
/// assert_eq!(mask_member_no("12-00034", MaskChar::Circle), "12-○○○34");
/// assert_eq!(mask_member_no("1234", MaskChar::X), "12XX");
/// ```
pub fn mask_member_no(member_no: &str, mask: MaskChar) -> String {
    let digits = member_no.chars().filter(char::is_ascii_digit).count();
    let hidden = |nth: usize| {
        if digits <= 4 {
            nth + 2 >= digits
        } else {
            nth >= 2 && nth + 2 < digits
        }
    };
    let mut nth = 0;
    member_no
        .chars()
        .map(|c| {
            if !c.is_ascii_digit() {
                return c;
            }
            let shown = if hidden(nth) { mask.as_char() } else { c };
            nth += 1;
            shown
        })
        .collect()
}

/// 연락처의 가운데 묶음을 가린다(BR-P7). 나눌 수 없으면 끝 4자리만 남기고 가린다.
///
/// # Examples
///
/// ```
/// use baeum_domain::{MaskChar, mask_phone_number};
///
/// assert_eq!(mask_phone_number("01012345678", MaskChar::Circle), "010-○○○○-5678");
/// ```
pub fn mask_phone_number(digits: &str, mask: MaskChar) -> String {
    let hide = |text: &str| -> String { text.chars().map(|_| mask.as_char()).collect() };
    match phone_groups(digits) {
        Some((head, middle, last)) => format!("{head}-{}-{last}", hide(middle)),
        None => {
            let keep = digits.chars().count().saturating_sub(4);
            digits
                .chars()
                .enumerate()
                .map(|(i, c)| if i < keep { mask.as_char() } else { c })
                .collect()
        }
    }
}

/// 가린 생년월일: 연도만 남긴다(BR-P7). 예: `1950년`
pub fn masked_birth_date(year: i32) -> String {
    format!("{year}년")
}

#[cfg(test)]
mod tests;
