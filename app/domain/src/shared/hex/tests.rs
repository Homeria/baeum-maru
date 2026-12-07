use super::*;

#[test]
fn reads_lowercase_hex_of_exact_length() {
    assert_eq!(parse::<2>("0aff"), Some([0x0a, 0xff]));
    for wrong in ["", "0a", "0af", "0aff00", "0aFF", "0ag0", "가나"] {
        assert_eq!(parse::<2>(wrong), None, "{wrong}");
    }
}
