use super::*;
use crate::infra::db::open_temp;

async fn call(host: &str, client: Option<&str>) -> VersionResponse {
    let (_dir, db) = open_temp().await;
    let mut headers = HeaderMap::new();
    if let Some(client) = client {
        headers.insert(VERSION_HEADER, client.parse().unwrap());
    }
    get_version(State(host.parse().unwrap()), State(db), headers)
        .await
        .unwrap()
        .0
}

#[tokio::test]
async fn compatible_when_only_patch_differs() {
    assert!(call("0.3.0", Some("0.3.9")).await.compatible);
}

#[tokio::test]
async fn incompatible_when_minor_differs() {
    assert!(!call("0.3.0", Some("0.4.0")).await.compatible);
}

#[tokio::test]
async fn incompatible_without_header() {
    assert!(!call("0.3.0", None).await.compatible);
}

#[tokio::test]
async fn incompatible_with_broken_header() {
    assert!(!call("0.3.0", Some("abc")).await.compatible);
}

#[tokio::test]
async fn reports_host_version() {
    assert_eq!(call("0.3.0", None).await.host_version, version::CURRENT);
}

#[tokio::test]
async fn br_h5_reports_bundle_id_and_generation() {
    let (_dir, db) = open_temp().await;
    let identity = data_bundle::read(&db).await.unwrap();

    let response = get_version(State("0.3.0".parse().unwrap()), State(db), HeaderMap::new())
        .await
        .unwrap()
        .0;

    assert_eq!(response.bundle_id, identity.bundle_id.to_string());
    assert_eq!(response.generation, 1);
}
