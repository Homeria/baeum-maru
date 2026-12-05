use super::*;

#[test]
fn session_token_round_trips_through_hex() {
    let token = SessionToken::new().unwrap();
    let hex = token.to_hex();

    assert_eq!(hex.len(), 64);
    assert_eq!(SessionToken::parse(&hex), Some(token));
}

#[test]
fn session_tokens_differ() {
    let first = SessionToken::new().unwrap();
    let second = SessionToken::new().unwrap();

    assert_ne!(first, second);
    assert_ne!(first.hash(), second.hash());
}

#[test]
fn rejects_malformed_session_token() {
    assert_eq!(SessionToken::parse(""), None);
    assert_eq!(SessionToken::parse(&"0".repeat(63)), None);
    assert_eq!(SessionToken::parse(&"g".repeat(64)), None);
    assert_eq!(SessionToken::parse(&"가".repeat(32)), None);
    assert!(SessionToken::parse(&"aB".repeat(32)).is_some());
}

#[test]
fn session_token_hash_is_sha256() {
    let token = SessionToken::parse(&"00".repeat(32)).unwrap();

    // 0x00 32바이트의 SHA-256
    let expected = "66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925";
    let hex: String = token.hash().iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, expected);
    assert!(!format!("{token:?}").contains("00"));
}

#[test]
fn verifies_only_the_same_secret() {
    let stored = hash("123456").unwrap();

    assert!(verify("123456", &stored));
    assert!(!verify("123457", &stored));
}

#[test]
fn stores_argon2id_without_the_secret() {
    let stored = hash("123456").unwrap();

    assert!(stored.starts_with("$argon2id$"), "{stored}");
    assert!(!stored.contains("123456"));
}

#[test]
fn same_secret_hashes_differently_each_time() {
    assert_ne!(hash("123456").unwrap(), hash("123456").unwrap());
}

#[test]
fn broken_stored_hash_never_matches() {
    assert!(!verify("123456", "망가진 값"));
    assert!(!verify("", ""));
}

#[test]
fn makes_different_recovery_codes() {
    let first = new_recovery_code().unwrap();
    let second = new_recovery_code().unwrap();

    assert_ne!(first, second);
    assert_eq!(first.as_str().len(), RecoveryCode::LEN);
}
