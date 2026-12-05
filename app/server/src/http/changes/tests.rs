use crate::test_support::http::{
    app, create_room, create_subject, create_term, get, next_change, open_changes, post,
};

#[tokio::test]
async fn saved_change_is_announced_by_kind() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    create_room(router).await;

    assert_eq!(next_change(&mut stream).await.as_deref(), Some(r#""room""#));
}

#[tokio::test]
async fn failed_change_is_not_announced() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    let refused = post(router.clone(), "/api/rooms", r#"{"name":""}"#).await;
    create_subject(router, "서예").await;

    assert!(!refused.status().is_success());
    // 실패한 강의실 저장은 건너뛰고 다음 과목 알림이 먼저 온다
    assert_eq!(
        next_change(&mut stream).await.as_deref(),
        Some(r#""subject""#)
    );
}

#[tokio::test]
async fn reading_is_not_announced() {
    let (_dir, _db, router) = app().await;
    let mut stream = open_changes(router.clone()).await;

    get(router.clone(), "/api/rooms").await;
    create_term(router).await;

    assert_eq!(next_change(&mut stream).await.as_deref(), Some(r#""term""#));
}
