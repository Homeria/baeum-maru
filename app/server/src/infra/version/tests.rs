use super::*;

fn v(s: &str) -> Version {
    s.parse().unwrap()
}

#[test]
fn parses_three_numbers() {
    assert_eq!(
        v("1.20.3"),
        Version {
            major: 1,
            minor: 20,
            patch: 3
        }
    );
}

#[test]
fn rejects_wrong_shapes() {
    for bad in ["", "0.1", "0.1.0.1", "0.a.1", "0.1.0-beta", "v0.1.0"] {
        assert!(bad.parse::<Version>().is_err(), "{bad}");
    }
}

#[test]
fn current_version_parses() {
    CURRENT.parse::<Version>().unwrap();
}

#[test]
fn compatible_when_only_patch_differs() {
    assert!(v("0.3.0").is_compatible_with(v("0.3.7")));
}

#[test]
fn incompatible_when_minor_or_major_differs() {
    assert!(!v("0.3.0").is_compatible_with(v("0.4.0")));
    assert!(!v("1.3.0").is_compatible_with(v("0.3.0")));
}
