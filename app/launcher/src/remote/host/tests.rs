use super::*;
use crate::remote::store::FILE;

fn host(byte: u8, generation: u32) -> HostIdentity {
    HostIdentity {
        bundle_id: DataBundleId::from_bytes([byte; 16]),
        generation,
    }
}

#[test]
fn br_h5_remembers_approved_host_and_newer_generation() {
    let dir = tempfile::tempdir().unwrap();

    remember(dir.path(), host(1, 1)).unwrap();
    assert_eq!(compare(&read(dir.path()), host(1, 1)), HostCheck::Same);

    remember(dir.path(), host(1, 2)).unwrap();
    assert_eq!(compare(&read(dir.path()), host(1, 1)), HostCheck::Older);
}

#[test]
fn br_h5_refuses_to_remember_older_or_other_host() {
    let dir = tempfile::tempdir().unwrap();
    remember(dir.path(), host(1, 2)).unwrap();

    assert!(remember(dir.path(), host(1, 1)).is_err());
    assert!(remember(dir.path(), host(2, 5)).is_err());
    assert_eq!(compare(&read(dir.path()), host(1, 2)), HostCheck::Same);
}

#[test]
fn remembering_host_keeps_device_token() {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        &Stored {
            device_token: Some("증표".to_owned()),
            certificate_fingerprint: Some("지문".to_owned()),
            ..Stored::default()
        },
    )
    .unwrap();

    remember(dir.path(), host(1, 1)).unwrap();

    assert_eq!(read(dir.path()).device_token.as_deref(), Some("증표"));
}

#[test]
fn older_file_without_host_reads_as_first() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join(FILE), r#"{"hostAddress":"192.168.0.12"}"#).unwrap();

    assert_eq!(compare(&read(dir.path()), host(1, 1)), HostCheck::First);
}

#[test]
fn br_h5_forgetting_host_lets_other_host_in() {
    let dir = tempfile::tempdir().unwrap();
    remember(dir.path(), host(1, 2)).unwrap();
    let stored = Stored {
        host_address: Some("192.168.0.12".to_owned()),
        device_token: Some("증표".to_owned()),
        approved_once: true,
        ..read(dir.path())
    };

    let stored = forgotten(stored);

    assert_eq!(compare(&stored, host(2, 1)), HostCheck::First);
    assert_eq!(stored.device_token, None);
    assert_eq!(stored.host_address.as_deref(), Some("192.168.0.12"));
    assert!(stored.approved_once);
}

#[test]
fn broken_host_id_from_host_is_refused() {
    assert!(seen_host("아무 글자", 1).is_err());
}
