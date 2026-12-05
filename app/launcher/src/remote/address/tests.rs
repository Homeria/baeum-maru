use super::*;

#[test]
fn address_shown_on_host_can_be_copied_as_is() {
    for input in [
        "192.168.0.12",
        " 192.168.0.12 ",
        "http://192.168.0.12",
        "http://192.168.0.12:47800/",
        "192.168.0.12:47800",
    ] {
        assert_eq!(
            normalize_address(input).as_deref(),
            Ok("192.168.0.12"),
            "{input}"
        );
    }
    assert_eq!(
        normalize_address("host-pc.local").as_deref(),
        Ok("host-pc.local")
    );
}

#[test]
fn unusable_address_is_refused() {
    for input in [
        "",
        "  ",
        "192.168.0.12:8080",
        "호스트",
        "192.168.0.12/api",
        "a b",
    ] {
        assert!(normalize_address(input).is_err(), "{input}");
    }
}
