use super::*;

#[test]
fn portable_when_data_folder_is_next_to_exe() {
    let exe_dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(exe_dir.path().join("data")).unwrap();

    let dir = DataDir::resolve(exe_dir.path(), PathBuf::from("app-data"));

    assert_eq!(dir, DataDir::Portable(exe_dir.path().join("data")));
}

#[test]
fn installed_without_data_folder() {
    let exe_dir = tempfile::tempdir().unwrap();

    let dir = DataDir::resolve(exe_dir.path(), PathBuf::from("app-data"));

    assert_eq!(dir, DataDir::Installed(PathBuf::from("app-data")));
}

#[test]
fn installed_when_data_is_a_file() {
    let exe_dir = tempfile::tempdir().unwrap();
    std::fs::write(exe_dir.path().join("data"), "").unwrap();

    let dir = DataDir::resolve(exe_dir.path(), PathBuf::from("app-data"));

    assert!(!dir.is_portable());
}
