use super::*;
use crate::infra::db::open_temp;

#[tokio::test]
async fn br_h4_new_db_starts_at_generation_one() {
    let (_dir, pool) = open_temp().await;

    let identity = read(&pool).await.unwrap();

    assert_eq!(identity.generation, 1);
}

#[tokio::test]
async fn br_h4_each_db_gets_its_own_bundle_id() {
    let (_a, one) = open_temp().await;
    let (_b, other) = open_temp().await;

    assert_ne!(
        read(&one).await.unwrap().bundle_id,
        read(&other).await.unwrap().bundle_id
    );
}

#[tokio::test]
async fn written_identity_reads_back() {
    let (_dir, pool) = open_temp().await;
    let identity = HostIdentity {
        bundle_id: DataBundleId::from_bytes([7; 16]),
        generation: 4,
    };

    write(&pool, identity).await.unwrap();

    assert_eq!(read(&pool).await.unwrap(), identity);
}

#[tokio::test]
async fn br_h4_raising_generation_keeps_bundle_id() {
    let (_dir, pool) = open_temp().await;
    let before = read(&pool).await.unwrap();

    assert_eq!(raise_generation(&pool).await.unwrap(), 2);

    let after = read(&pool).await.unwrap();
    assert_eq!(after.bundle_id, before.bundle_id);
    assert_eq!(after.generation, 2);
}

#[tokio::test]
async fn row_cannot_be_deleted() {
    let (_dir, pool) = open_temp().await;

    let deleted = sqlx::query("DELETE FROM data_bundle").execute(&pool).await;

    assert!(deleted.is_err());
    assert!(read(&pool).await.is_ok());
}

#[tokio::test]
async fn reads_closed_file() {
    let (dir, pool) = open_temp().await;
    let identity = read(&pool).await.unwrap();
    pool.close().await;

    assert_eq!(
        read_file(&crate::infra::db::file(dir.path())).await,
        Some(identity)
    );
}
