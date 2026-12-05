//! 이 PC의 이름. 승인 요청 때 호스트 화면에 보인다(BR-K15).

/// 이 PC의 이름(예: 컴퓨터 이름). 승인 요청 때 호스트 화면에 보인다. 직원이 고칠 수 있다.
pub(crate) fn computer_name() -> Option<String> {
    // Windows는 COMPUTERNAME, 리눅스는 /etc/hostname
    std::env::var("COMPUTERNAME")
        .ok()
        .or_else(|| std::fs::read_to_string("/etc/hostname").ok())
        .map(|name| name.trim().to_owned())
        .filter(|name| !name.is_empty())
}
