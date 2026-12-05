use super::*;

#[test]
fn suggested_name_cannot_point_to_another_folder() {
    assert_eq!(
        suggested_name("2027년 1학기 게시용 강좌별.xlsx"),
        "2027년 1학기 게시용 강좌별.xlsx"
    );
    assert_eq!(suggested_name("../../a/b:c.xlsx"), "abc.xlsx");
    assert_eq!(suggested_name("  "), "결과 명단.xlsx");
}
