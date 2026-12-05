//! 명단 칸.

/// 결과 명단에 넣을 수 있는 칸. [`RosterColumn::ALL`]의 순서가 명단의 칸 순서다.
///
/// 우선 배정 사유와 포기 사유는 어느 명단에도 넣지 않으므로 없다(BR-P8).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RosterColumn {
    /// 강좌 이름.
    CourseName,
    /// 정원.
    Capacity,
    /// 결과(당첨·대기·포기).
    Result,
    /// 대기 순번.
    WaitlistNumber,
    /// 회원 이름.
    Name,
    /// 회원번호.
    MemberNo,
    /// 연락처.
    PhoneNumber,
    /// 생년월일.
    BirthDate,
    /// 성별.
    Gender,
    /// 우선(자리 보장으로 당첨됐는지). 게시용은 색칠로 보인다(BR-P4).
    Guaranteed,
}

impl RosterColumn {
    /// 모든 칸. 원본 명단의 칸 순서.
    pub const ALL: [RosterColumn; 10] = [
        RosterColumn::CourseName,
        RosterColumn::Capacity,
        RosterColumn::Result,
        RosterColumn::WaitlistNumber,
        RosterColumn::Name,
        RosterColumn::MemberNo,
        RosterColumn::PhoneNumber,
        RosterColumn::BirthDate,
        RosterColumn::Gender,
        RosterColumn::Guaranteed,
    ];

    /// DB와 JSON에 쓰는 이름. 예: `phone_number`
    pub fn code(self) -> &'static str {
        match self {
            RosterColumn::CourseName => "course_name",
            RosterColumn::Capacity => "capacity",
            RosterColumn::Result => "result",
            RosterColumn::WaitlistNumber => "waitlist_number",
            RosterColumn::Name => "name",
            RosterColumn::MemberNo => "member_no",
            RosterColumn::PhoneNumber => "phone_number",
            RosterColumn::BirthDate => "birth_date",
            RosterColumn::Gender => "gender",
            RosterColumn::Guaranteed => "guaranteed",
        }
    }

    /// 명단 머리글. 예: `연락처`
    pub fn label(self) -> &'static str {
        match self {
            RosterColumn::CourseName => "강좌",
            RosterColumn::Capacity => "정원",
            RosterColumn::Result => "결과",
            RosterColumn::WaitlistNumber => "대기 순번",
            RosterColumn::Name => "이름",
            RosterColumn::MemberNo => "회원번호",
            RosterColumn::PhoneNumber => "연락처",
            RosterColumn::BirthDate => "생년월일",
            RosterColumn::Gender => "성별",
            RosterColumn::Guaranteed => "우선",
        }
    }
}
