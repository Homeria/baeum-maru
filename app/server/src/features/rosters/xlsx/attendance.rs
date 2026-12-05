//! 출석부(BR-P12, BR-P13): 강좌마다 시트 하나. 맨 위에 강좌 이름, 강사, 수업 시간과 강의실을
//! 쓰고, 당첨자마다 한 줄에 수업 날짜 칸을 둔다.
//!
//! 강사가 강의실에서 체크하는 종이라 자리 보장 색칠(BR-P4)은 하지 않는다. 날짜 칸이 많으면
//! A4 가로로 나눠 인쇄하고, 장마다 위쪽 제목 줄과 왼쪽 열(줄 번호, 회원 칸)을 반복한다.

use baeum_domain::{RosterColumn, RosterKind, RosterSpec};
use rust_xlsxwriter::{Format, FormatAlign, Workbook, Worksheet, XlsxError};
use time::{Date, Weekday};

use super::{FONT, RosterTerm, TableFormats, cell, column_width, sheet_names};
use crate::features::courses::repository::{ScheduleRecord, ScheduleRoom};
use crate::features::rosters::repository::{RosterCourse, RosterEntry, RosterResult};

/// 표 글씨 크기. 원본 명단과 같다.
const FONT_SIZE: f64 = 11.0;
/// 제목 글씨 크기.
const TITLE_SIZE: f64 = 16.0;
/// 표 머리글 줄. 0번 제목, 1번 강사·수업 시간·강의실, 2번은 비운다.
const HEADER_ROW: u32 = 3;
/// 날짜 칸 너비. `12/31(화)`가 들어가고 체크할 자리가 남게.
const DATE_WIDTH: f64 = 9.0;
/// 회원 줄 높이. 손으로 체크하기 쉽게 조금 높게.
const ROW_HEIGHT: f64 = 24.0;

/// 출석부 Excel 파일의 내용을 만든다. 날짜 칸은 `term`의 기간을 따른다(BR-P13).
pub fn attendance_sheets(
    spec: &RosterSpec,
    roster: &[RosterCourse],
    term: &RosterTerm<'_>,
) -> Result<Vec<u8>, XlsxError> {
    debug_assert_eq!(spec.kind(), RosterKind::Attendance);
    let formats = TableFormats::new(FONT_SIZE);
    let base = Format::new()
        .set_font_name(FONT)
        .set_align(FormatAlign::Left)
        .set_align(FormatAlign::VerticalCenter);
    let title = base.clone().set_bold().set_font_size(TITLE_SIZE);
    let note = base.set_font_size(FONT_SIZE);
    let member_columns = member_columns(spec);
    let names = sheet_names(roster);

    let mut workbook = Workbook::new();
    for (course, name) in roster.iter().zip(names) {
        let sheet = workbook.add_worksheet();
        sheet.set_name(name)?;
        // 합치지 않고 첫 칸에 쓴다. 나눠 인쇄해도 장마다 왼쪽에 보이고 옆 빈칸으로 이어진다
        sheet.write_string_with_format(0, 0, format!("{} 출석부", course.name), &title)?;
        sheet.set_row_height(0, 30.0)?;
        sheet.write_string_with_format(1, 0, course_info(course), &note)?;

        let dates = class_dates(course, term);
        write_header(sheet, &member_columns, &dates, &formats)?;
        let left = u16::try_from(member_columns.len()).unwrap_or(u16::MAX);
        for ((row, number), entry) in (HEADER_ROW + 1..).zip(1u32..).zip(attendees(course, term)) {
            sheet.write_number_with_format(row, 0, number, &formats.body)?;
            for (col, column) in (1u16..).zip(&member_columns) {
                cell(spec, course, entry, *column).write(sheet, row, col, &formats.body)?;
            }
            for col in (left + 1..).take(dates.len()) {
                sheet.write_blank(row, col, &formats.body)?;
            }
            sheet.set_row_height(row, ROW_HEIGHT)?;
        }

        sheet.set_freeze_panes(HEADER_ROW + 1, left + 1)?;
        sheet.set_repeat_rows(0, HEADER_ROW)?;
        sheet.set_repeat_columns(0, left)?;
        sheet.set_paper_size(9); // 9 = A4
        sheet.set_landscape();
    }
    workbook.save_to_buffer()
}

/// 번호 다음에 넣는 회원 칸: 이름과 고른 칸(회원번호, 연락처, 생년월일, 성별).
fn member_columns(spec: &RosterSpec) -> Vec<RosterColumn> {
    spec.columns()
        .iter()
        .copied()
        .filter(|column| !matches!(column, RosterColumn::CourseName | RosterColumn::Capacity))
        .collect()
}

/// 머리글 줄: 번호, 회원 칸, 날짜 칸. 칸 너비도 정한다.
fn write_header(
    sheet: &mut Worksheet,
    member_columns: &[RosterColumn],
    dates: &[Date],
    formats: &TableFormats,
) -> Result<(), XlsxError> {
    let header = &formats.header;
    sheet.write_string_with_format(HEADER_ROW, 0, "번호", header)?;
    sheet.set_column_width(0, 6.0)?;
    let mut col = 1u16;
    for column in member_columns {
        sheet.write_string_with_format(HEADER_ROW, col, column.label(), header)?;
        sheet.set_column_width(col, column_width(*column))?;
        col += 1;
    }
    for date in dates {
        sheet.write_string_with_format(HEADER_ROW, col, date_label(*date), header)?;
        sheet.set_column_width(col, DATE_WIDTH)?;
        col += 1;
    }
    Ok(())
}

/// 출석부에 넣을 당첨자(BR-P12). 이름 가나다순, 같으면 회원번호 순.
/// 확정 받기를 켠 학기는 확정한 당첨자만.
fn attendees<'a>(course: &'a RosterCourse, term: &RosterTerm<'_>) -> Vec<&'a RosterEntry> {
    let mut entries: Vec<&RosterEntry> = course
        .entries
        .iter()
        .filter(|entry| entry.result == RosterResult::Selected)
        .filter(|entry| !term.confirmation_required || entry.confirmed)
        .collect();
    entries.sort_by(|a, b| {
        (a.member.name.expose(), a.member.member_no.expose())
            .cmp(&(b.member.name.expose(), b.member.member_no.expose()))
    });
    entries
}

/// 학기 안에서 그 강좌의 수업이 있는 날(BR-P13).
fn class_dates(course: &RosterCourse, term: &RosterTerm<'_>) -> Vec<Date> {
    let weekdays: Vec<Weekday> = course
        .schedules
        .iter()
        .map(|schedule| schedule.weekday)
        .collect();
    term.period.dates_on(&weekdays)
}

/// 날짜 칸 머리글. 예: `3/2(화)`
fn date_label(date: Date) -> String {
    format!(
        "{}/{}({})",
        u8::from(date.month()),
        date.day(),
        weekday_label(date.weekday())
    )
}

fn weekday_label(weekday: Weekday) -> &'static str {
    match weekday {
        Weekday::Monday => "월",
        Weekday::Tuesday => "화",
        Weekday::Wednesday => "수",
        Weekday::Thursday => "목",
        Weekday::Friday => "금",
        Weekday::Saturday => "토",
        Weekday::Sunday => "일",
    }
}

/// 제목 아래 한 줄: 강사, 수업 시간, 강의실. 없으면 비운다.
/// 예: `강사: 김강사    수업 시간: 화·목 10:00~11:00    강의실: 본관 201호`
fn course_info(course: &RosterCourse) -> String {
    let (times, room) = schedule_summary(&course.schedules);
    format!(
        "강사: {}    수업 시간: {times}    강의실: {room}",
        course.instructor_name.as_deref().unwrap_or("")
    )
}

/// 수업 시간과 강의실 요약. 강좌 목록 화면과 같은 모양이다.
///
/// 시각(과 강의실)이 같은 줄은 요일을 `·`로 묶는다. 모든 줄이 같은 강의실이면 강의실을 따로
/// 돌려주고, 줄마다 다르면 시각 뒤에 붙이고 강의실은 `요일마다 다름`이다.
/// 예: (`월·수 10:00~11:00, 금 14:00~15:00`, `본관 201호`)
fn schedule_summary(schedules: &[ScheduleRecord]) -> (String, String) {
    let room_id = |schedule: &ScheduleRecord| schedule.room.as_ref().map(|room| room.id);
    let first_room = schedules.first().and_then(room_id);
    let same_room = schedules
        .iter()
        .all(|schedule| room_id(schedule) == first_room);

    // (시각 글자, 요일들). 처음 나온 순서를 지킨다
    let mut groups: Vec<(String, Vec<&str>)> = Vec::new();
    for schedule in schedules {
        let time = format!("{}~{}", schedule.start, schedule.end);
        let text = if same_room {
            time
        } else {
            let place = schedule
                .room
                .as_ref()
                .map_or_else(|| "강의실 없음".to_owned(), room_label);
            format!("{time} {place}")
        };
        let day = weekday_label(schedule.weekday);
        match groups.iter_mut().find(|(group, _)| *group == text) {
            Some((_, days)) => days.push(day),
            None => groups.push((text, vec![day])),
        }
    }
    let times = groups
        .iter()
        .map(|(text, days)| format!("{} {text}", days.join("·")))
        .collect::<Vec<_>>()
        .join(", ");

    let room = match schedules
        .first()
        .and_then(|schedule| schedule.room.as_ref())
    {
        _ if !same_room => "요일마다 다름".to_owned(),
        Some(room) => room_label(room),
        None => String::new(),
    };
    (times, room)
}

/// 강의실 이름. 건물이 있으면 앞에 붙인다. 예: `본관 201호`
fn room_label(room: &ScheduleRoom) -> String {
    if room.building.is_empty() {
        room.name.clone()
    } else {
        format!("{} {}", room.building, room.name)
    }
}

#[cfg(test)]
mod tests;
