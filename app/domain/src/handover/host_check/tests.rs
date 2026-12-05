use super::*;

fn identity(byte: u8, generation: u32) -> HostIdentity {
    HostIdentity {
        bundle_id: DataBundleId::from_bytes([byte; 16]),
        generation,
    }
}

#[test]
fn br_h5_first_host_is_remembered() {
    assert_eq!(check_host(None, identity(1, 3)), HostCheck::First);
}

#[test]
fn br_h5_same_or_newer_generation_connects() {
    assert_eq!(
        check_host(Some(identity(1, 2)), identity(1, 2)),
        HostCheck::Same
    );
    assert_eq!(
        check_host(Some(identity(1, 2)), identity(1, 3)),
        HostCheck::Newer
    );
    assert!(HostCheck::Newer.can_connect());
}

#[test]
fn br_h5_older_generation_or_other_bundle_is_refused() {
    let older = check_host(Some(identity(1, 3)), identity(1, 2));
    let other = check_host(Some(identity(1, 3)), identity(2, 9));

    assert_eq!(older, HostCheck::Older);
    assert_eq!(other, HostCheck::OtherBundle);
    assert!(!older.can_connect());
    assert!(!other.can_connect());
}
