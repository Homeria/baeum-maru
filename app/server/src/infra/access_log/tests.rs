use time::macros::datetime;

use super::*;
use crate::infra::db::open_temp;
use crate::test_support::data::insert_staff;

#[tokio::test]
async fn records_event_with_and_without_staff() {
    let (_dir, pool) = open_temp().await;
    let staff_id = insert_staff(&pool, "직원1", "staff", None).await.unwrap();
    let now = datetime!(2026-11-15 01:02:03 UTC);

    record(&pool, Some(staff_id), AccessEvent::Login, now)
        .await
        .unwrap();
    record(&pool, None, AccessEvent::LoginFailed, now)
        .await
        .unwrap();

    assert_eq!(
        list_for_test(&pool).await,
        [
            (Some(staff_id), "login".to_owned()),
            (None, "login_failed".to_owned()),
        ]
    );
}
