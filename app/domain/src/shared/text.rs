//! 글자 칸 확인 도우미: 앞뒤 공백을 지우고 글자 수를 센다.
//!
//! 오류는 개념마다 다르므로 부르는 쪽이 넘긴다.

/// 꼭 받는 글자 칸. NUL 글자가 있으면 `invalid_char`, 앞뒤 공백을 지운 뒤 비었으면 `empty`,
/// `max_chars`자를 넘으면 `too_long`.
pub(crate) fn required_text<E>(
    input: &str,
    max_chars: usize,
    empty: E,
    too_long: E,
    invalid_char: E,
) -> Result<String, E> {
    match optional_text(input, max_chars, too_long, invalid_char)? {
        Some(text) => Ok(text),
        None => Err(empty),
    }
}

/// 받지 않아도 되는 글자 칸. NUL 글자가 있으면 `invalid_char`, 앞뒤 공백을 지운 뒤 비었으면
/// `None`, `max_chars`자를 넘으면 `too_long`.
///
/// NUL(`\0`)은 Rust는 한 글자로 세지만 SQLite `length()`는 그 앞에서 끊어 세어 DB 제약과 어긋난다.
/// 어디에 있든 받지 않는다.
pub(crate) fn optional_text<E>(
    input: &str,
    max_chars: usize,
    too_long: E,
    invalid_char: E,
) -> Result<Option<String>, E> {
    if input.contains('\0') {
        return Err(invalid_char);
    }
    let trimmed = input.trim();
    match trimmed.chars().count() {
        0 => Ok(None),
        n if n > max_chars => Err(too_long),
        _ => Ok(Some(trimmed.to_owned())),
    }
}

#[cfg(test)]
mod tests;
