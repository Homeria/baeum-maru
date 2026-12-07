use time::macros::datetime;

use super::*;
use crate::infra::db::open_temp;

fn now() -> OffsetDateTime {
    datetime!(2026-12-08 00:00 UTC)
}

async fn stored(pool: &SqlitePool) -> (Vec<u8>, Vec<u8>) {
    sqlx::query_as("SELECT certificate, private_key FROM host_certificate")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn br_k18_keeps_certificate_once_made() {
    let (_dir, pool) = open_temp().await;

    ensure(&pool, now()).await.unwrap();
    let first = stored(&pool).await;
    ensure(&pool, now()).await.unwrap();

    assert!(!first.0.is_empty());
    assert_eq!(stored(&pool).await, first);
}

#[tokio::test]
async fn br_k18_each_db_gets_its_own_certificate() {
    let (_a, one) = open_temp().await;
    let (_b, other) = open_temp().await;

    ensure(&one, now()).await.unwrap();
    ensure(&other, now()).await.unwrap();

    let (one, other) = (stored(&one).await, stored(&other).await);
    assert_ne!(one.0, other.0);
    assert_ne!(one.1, other.1);
}

#[tokio::test]
async fn br_k18_stored_key_belongs_to_certificate() {
    let (_dir, pool) = open_temp().await;

    ensure(&pool, now()).await.unwrap();

    let (certificate, private_key) = stored(&pool).await;
    let key = rcgen::KeyPair::try_from(private_key).unwrap();
    // 인증서(DER) 안에는 공개 키가 그대로 들어 있다
    let public_key = key.public_key_raw();
    assert!(
        certificate
            .windows(public_key.len())
            .any(|part| part == public_key)
    );
}
