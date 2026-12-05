use super::*;

#[test]
fn device_name_is_trimmed_and_one_line() {
    let name = DeviceName::parse("  접수\n노트북 ").unwrap();

    assert_eq!(name.as_str(), "접수 노트북");
}

#[test]
fn device_name_length() {
    assert_eq!(DeviceName::parse(" \t"), Err(DeviceError::EmptyName));
    assert!(DeviceName::parse(&"가".repeat(40)).is_ok());
    assert_eq!(
        DeviceName::parse(&"가".repeat(41)),
        Err(DeviceError::NameTooLong)
    );
}
