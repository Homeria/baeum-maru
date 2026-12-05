use super::*;

#[test]
fn host_address_is_a_usable_ipv4_when_found() {
    // 네트워크가 없는 PC에서는 못 찾을 수 있다. 찾았으면 다른 PC가 쓸 수 있는 모양이어야 한다
    if let Some(address) = host_address() {
        let ip: Ipv4Addr = address.parse().unwrap();
        assert!(!ip.is_loopback() && !ip.is_unspecified(), "{address}");
    }
}
