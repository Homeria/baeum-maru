use super::*;

#[test]
fn saving_one_thing_keeps_the_other() {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        &Stored {
            device_token: Some("증표".to_owned()),
            certificate_fingerprint: Some("지문".to_owned()),
            approval_code: Some("123456".to_owned()),
            ..Stored::default()
        },
    )
    .unwrap();

    let stored = Stored {
        host_address: Some("192.168.0.12".to_owned()),
        ..read(dir.path())
    };
    write(dir.path(), &stored).unwrap();

    let read_back = read(dir.path());
    assert_eq!(read_back.host_address.as_deref(), Some("192.168.0.12"));
    assert_eq!(read_back.device_token.as_deref(), Some("증표"));
}

#[test]
fn older_file_without_approved_once_reads_as_not_yet() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join(FILE), r#"{"hostAddress":"192.168.0.12"}"#).unwrap();

    let stored = read(dir.path());

    assert_eq!(stored.host_address.as_deref(), Some("192.168.0.12"));
    assert!(!stored.approved_once);
}

#[test]
fn missing_or_broken_file_means_nothing_saved() {
    let dir = tempfile::tempdir().unwrap();
    assert!(read(dir.path()).host_address.is_none());

    std::fs::write(dir.path().join(FILE), "망가진 내용").unwrap();
    assert!(read(dir.path()).host_address.is_none());
}

#[test]
fn br_k18_token_from_unknown_host_is_dropped() {
    let dir = tempfile::tempdir().unwrap();
    let older = r#"{"hostAddress":"192.168.0.12","deviceToken":"증표","approvalCode":"123456","approvedOnce":true}"#;
    std::fs::write(dir.path().join(FILE), older).unwrap();

    let stored = read(dir.path());

    assert!(stored.device_token.is_none());
    assert!(stored.approval_code.is_none());
    assert_eq!(stored.host_address.as_deref(), Some("192.168.0.12"));
    assert!(stored.approved_once);
}
