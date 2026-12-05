//! 명단 종류와 종류마다 넣고 가리는 칸(BR-P1, BR-P2, BR-P5, BR-P6, BR-P12).

use std::fmt;

use super::RosterColumn;

/// 결과 명단의 종류(BR-P1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RosterKind {
    /// 원본 명단. 강좌마다 시트 하나에 당첨자와 대기자를 나란히 둔다.
    Raw,
    /// 게시용 강좌별. 강좌마다 시트 하나.
    PostedByCourse,
    /// 게시용 회원별. 회원 한 명이 한 줄.
    PostedByMember,
    /// 출석부. 강좌마다 시트 하나에 당첨자와 수업 날짜 칸(BR-P12, BR-P13).
    Attendance,
}

impl RosterKind {
    /// 모든 종류. 화면 순서.
    pub const ALL: [RosterKind; 4] = [
        RosterKind::Raw,
        RosterKind::PostedByCourse,
        RosterKind::PostedByMember,
        RosterKind::Attendance,
    ];

    /// DB에 쓰는 이름. 예: `posted_by_course`
    pub fn code(self) -> &'static str {
        match self {
            RosterKind::Raw => "raw",
            RosterKind::PostedByCourse => "posted_by_course",
            RosterKind::PostedByMember => "posted_by_member",
            RosterKind::Attendance => "attendance",
        }
    }

    /// 이 종류에 늘 들어가는 칸(BR-P2, BR-P3, BR-P4, BR-P12).
    ///
    /// 원본은 강좌 이름과 정원을 시트 이름에, 결과를 당첨자·대기자 묶음으로 보여 준다.
    /// 출석부는 강좌 이름과 정원을 시트 이름과 제목에 쓰고, 당첨자만 넣어 결과 칸이 없다.
    pub fn fixed_columns(self) -> &'static [RosterColumn] {
        use RosterColumn::*;
        match self {
            RosterKind::Attendance => &[CourseName, Capacity, Name],
            RosterKind::Raw | RosterKind::PostedByCourse | RosterKind::PostedByMember => &[
                CourseName,
                Capacity,
                Result,
                WaitlistNumber,
                Name,
                MemberNo,
                Guaranteed,
            ],
        }
    }

    /// 이 종류에서 넣을지 고르는 칸(BR-P2, BR-P5, BR-P12).
    pub fn optional_columns(self) -> &'static [RosterColumn] {
        use RosterColumn::*;
        match self {
            RosterKind::Attendance => &[MemberNo, PhoneNumber, BirthDate, Gender],
            RosterKind::Raw | RosterKind::PostedByCourse | RosterKind::PostedByMember => {
                &[PhoneNumber, BirthDate, Gender]
            }
        }
    }

    /// 이 종류에서 가릴지 고르는 칸(BR-P6).
    pub fn maskable_columns(self) -> &'static [RosterColumn] {
        use RosterColumn::*;
        match self {
            RosterKind::Raw | RosterKind::Attendance => &[Name, MemberNo, PhoneNumber, BirthDate],
            RosterKind::PostedByCourse | RosterKind::PostedByMember => &[Name, MemberNo],
        }
    }

    /// 이 종류에서 넣으면 늘 가리는 칸(BR-P5).
    pub fn always_masked_columns(self) -> &'static [RosterColumn] {
        use RosterColumn::*;
        match self {
            RosterKind::Raw | RosterKind::Attendance => &[],
            RosterKind::PostedByCourse | RosterKind::PostedByMember => &[PhoneNumber, BirthDate],
        }
    }
}

impl fmt::Display for RosterKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            RosterKind::Raw => "원본",
            RosterKind::PostedByCourse => "게시용 강좌별",
            RosterKind::PostedByMember => "게시용 회원별",
            RosterKind::Attendance => "출석부",
        })
    }
}

#[cfg(test)]
mod tests;
