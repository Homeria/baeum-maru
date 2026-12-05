use super::*;

/// 명세를 `app/server/openapi.json`에 쓴다. `just check`가 커밋한 파일과 견준다.
#[test]
fn export_openapi() {
    let json = ApiDocs::openapi()
        .to_pretty_json()
        .expect("명세를 JSON으로 바꾸지 못함");
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/openapi.json");
    std::fs::write(path, json + "\n").expect("openapi.json을 쓰지 못함");
}
