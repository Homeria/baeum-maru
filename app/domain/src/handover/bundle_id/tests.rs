use super::*;

const TEXT: &str = "00112233445566778899aabbccddeeff";

#[test]
fn bundle_id_reads_and_writes_lowercase_hex() {
    let id = DataBundleId::parse(TEXT).unwrap();

    assert_eq!(id.to_string(), TEXT);
}

#[test]
fn bundle_id_refuses_other_text() {
    for text in [
        "",
        "0011",
        &TEXT.to_uppercase(),
        &format!("{}zz", &TEXT[..30]),
    ] {
        assert_eq!(DataBundleId::parse(text), Err(DataBundleIdError), "{text}");
    }
}
