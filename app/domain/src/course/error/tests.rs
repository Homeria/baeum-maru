use super::*;

#[test]
fn error_message_names_the_row() {
    assert_eq!(
        CourseError::EndNotAfterStart { row: 2 }.to_string(),
        "2번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다"
    );
}
