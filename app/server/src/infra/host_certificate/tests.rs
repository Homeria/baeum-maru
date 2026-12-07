use time::macros::datetime;

use super::*;
use crate::infra::db::open_temp;

async fn certificate(pool: &SqlitePool) -> HostCertificate {
    load_or_create(pool, datetime!(2026-12-08 00:00 UTC))
        .await
        .unwrap()
}

#[tokio::test]
async fn br_k18_keeps_certificate_once_made() {
    let (_dir, pool) = open_temp().await;

    let first = certificate(&pool).await;
    let again = certificate(&pool).await;

    assert_eq!(again.certificate, first.certificate);
    assert!(again.private_key == first.private_key);
}

#[tokio::test]
async fn br_k18_each_db_gets_its_own_certificate() {
    let (_a, one) = open_temp().await;
    let (_b, other) = open_temp().await;

    let (one, other) = (certificate(&one).await, certificate(&other).await);

    assert_ne!(one.certificate, other.certificate);
    assert!(one.private_key != other.private_key);
}
