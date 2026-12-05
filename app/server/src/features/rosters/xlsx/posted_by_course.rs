//! 게시용 강좌별 명단(BR-P3, BR-P4): 강좌마다 시트 하나. 맨 위에 강좌 이름과 정원을 제목으로
//! 쓰고, 원본처럼 당첨자와 대기자를 나란히 둔다.
//!
//! 붙여 두고 어르신들이 보므로 글씨를 크게 한다. 포기한 신청은 넣지 않는다.

use baeum_domain::RosterSpec;
use rust_xlsxwriter::{Workbook, XlsxError};

use super::side_by_side::{table_width, write_side_by_side};
use super::{Heading, TableFormats, course_title, print_on_a4, sheet_names};
use crate::features::rosters::repository::RosterCourse;

/// 게시용 표의 글씨 크기.
const FONT_SIZE: f64 = 14.0;
/// 글씨가 커서 칸도 원본보다 넓게.
const WIDTH_SCALE: f64 = 1.4;
/// 제목 아래 안내 줄.
const NOTE: &str =
    "※ 동명이인은 회원번호를 함께 확인해 주세요. 대기 순번은 이 강좌의 대기자 명단 순서입니다.";
/// 표 머리글 줄. 0번 제목, 1번 안내, 2번은 비운다.
const HEADER_ROW: u32 = 3;

/// 게시용 강좌별 명단 Excel 파일의 내용을 만든다.
pub fn posted_by_course(spec: &RosterSpec, roster: &[RosterCourse]) -> Result<Vec<u8>, XlsxError> {
    let heading = Heading::new(20.0);
    let formats = TableFormats::new(FONT_SIZE);
    let width = table_width(spec);
    let names = sheet_names(roster);

    let mut workbook = Workbook::new();
    for (course, name) in roster.iter().zip(names) {
        let sheet = workbook.add_worksheet();
        sheet.set_name(name)?;
        heading.write(sheet, width, &course_title(course), &[NOTE])?;
        write_side_by_side(sheet, spec, course, &formats, HEADER_ROW, WIDTH_SCALE)?;
        sheet.set_repeat_rows(HEADER_ROW, HEADER_ROW)?;
        print_on_a4(sheet);
    }
    workbook.save_to_buffer()
}

#[cfg(test)]
mod tests;
