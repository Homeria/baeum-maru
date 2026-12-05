use super::*;

#[test]
fn br_p7_masks_names() {
    let cases = [
        ("홍길동", "홍○동"),
        ("남궁민수", "남○○수"),
        ("김철", "김○"),
        ("김", "김"),
        ("", ""),
    ];
    for (name, masked) in cases {
        assert_eq!(mask_name(name, MaskChar::Circle), masked, "{name}");
    }
}

#[test]
fn br_p7_masks_member_numbers_by_digits() {
    let cases = [
        ("12-00034", "12-***34"),
        ("2027015", "20***15"),
        ("A12345", "A12*45"),
        ("1234", "12**"),
        ("7", "*"),
    ];
    for (no, masked) in cases {
        assert_eq!(mask_member_no(no, MaskChar::Asterisk), masked, "{no}");
    }
}

#[test]
fn br_p7_masks_middle_of_phone_numbers() {
    let cases = [
        ("01012345678", "010-XXXX-5678"),
        ("0311234567", "031-XXX-4567"),
        ("021234567", "02-XXX-4567"),
        ("0212345678", "02-XXXX-5678"),
    ];
    for (digits, masked) in cases {
        assert_eq!(mask_phone_number(digits, MaskChar::X), masked, "{digits}");
    }
}

#[test]
fn phone_numbers_that_cannot_be_split_keep_last_four() {
    assert_eq!(mask_phone_number("12345", MaskChar::X), "X2345");
}

#[test]
fn br_p7_birth_date_keeps_year() {
    assert_eq!(masked_birth_date(1950), "1950년");
}
