//! 역할과 역할마다 할 수 있는 일(BR-K3).

/// 직원의 역할 (BR-K3).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    /// 관리자. 모든 일을 한다.
    Admin,
    /// 직원. 직원 관리와 접속 기록 보기 말고 모두.
    Staff,
    /// 임시 직원(사회복무요원, 자원봉사자). 보기, 회원 등록·고치기, 신청 받기·지우기만.
    TempStaff,
    /// 조회 전용. 보기만.
    ReadOnly,
}

/// 역할에 따라 할 수 있는지가 갈리는 일. [`Role::can`]에 쓴다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    /// 모든 목록과 항목 보기.
    View,
    /// 회원 등록·고치기.
    EditMembers,
    /// 회원 지우기.
    DeleteMembers,
    /// 학기·강좌 등록·고치기·지우기.
    EditCourses,
    /// 기초 정보(과목·강의실·강사) 등록·고치기·지우기.
    EditReferenceData,
    /// 신청 받기·지우기.
    TakeApplications,
    /// 신청 규칙을 어긴 신청을 사유를 적고 받기(BR-A6).
    OverrideRules,
    /// 신청에 우선 배정 사유 붙이기·떼기(BR-S12).
    AssignPriority,
    /// 추첨·재추첨·선발 마감(BR-L4, BR-L5). 호스트 PC에서만 한다(BR-L6)는 앱이 따로 확인한다.
    RunLottery,
    /// 선발 마감 뒤 포기와 대기자 연락 결과 남기기, 확정(BR-C2, BR-C3, BR-W2).
    RecordWithdrawals,
    /// 잘못 처리한 포기·확정 바로잡기(BR-W8, BR-C4).
    CorrectWithdrawals,
    /// 원본 명단 내보내기(BR-P10). 게시용 명단은 보기와 같다.
    ExportRawRoster,
    /// 출석부 내보내기(BR-P10). 원본 명단과 역할은 같지만 할 일이 달라 따로 둔다.
    ExportAttendanceSheet,
    /// 기관 이름 고치기(BR-O1).
    EditOrganization,
    /// 우선 배정 사유 목록 바꾸기(BR-S10).
    ManagePriorityReasons,
    /// 직원 계정 관리.
    ManageStaff,
    /// 접속 기록 보기.
    ViewAccessLog,
    /// 백업 목록 보기, 지금 백업, 두 번째 위치 바꾸기(ADR 0011). 두 번째 위치는 호스트 PC에서만
    /// 바꾼다는 것은 앱이 따로 확인한다.
    ManageBackups,
    /// 기기 승인·거절, 승인한 기기 보기와 승인 취소(BR-K15, BR-K16). 승인·거절은 호스트 PC에서만
    /// 한다는 것은 앱이 따로 확인한다.
    ManageDevices,
    /// 호스트 넘기기(BR-H1). 호스트 PC에서만 한다는 것은 앱이 따로 확인한다.
    HandOverHost,
    /// 공용 메모 쓰기, 그리고 자기가 쓴 메모 지우기(BR-N1, BR-N2).
    WriteSharedMemos,
    /// 남이 쓴 공용 메모 지우기(BR-N2).
    DeleteAnySharedMemo,
}

impl Role {
    /// 모든 역할. 화면 순서.
    pub const ALL: [Role; 4] = [Role::Admin, Role::Staff, Role::TempStaff, Role::ReadOnly];

    /// DB와 JSON에 쓰는 이름. 예: `temp_staff`
    pub fn code(self) -> &'static str {
        match self {
            Role::Admin => "admin",
            Role::Staff => "staff",
            Role::TempStaff => "temp_staff",
            Role::ReadOnly => "read_only",
        }
    }

    /// [`Role::code`]의 이름에서 역할을 찾는다. 모르는 이름이면 `None`.
    pub fn from_code(code: &str) -> Option<Self> {
        Role::ALL.into_iter().find(|role| role.code() == code)
    }

    /// 이 역할이 `action`을 할 수 있는지. 표는 BUSINESS_RULES의 "역할별로 할 수 있는 일".
    pub fn can(self, action: Action) -> bool {
        match (self, action) {
            (_, Action::View) | (Role::Admin, _) => true,
            (
                Role::Staff,
                Action::CorrectWithdrawals
                | Action::EditOrganization
                | Action::ManagePriorityReasons
                | Action::ManageStaff
                | Action::ViewAccessLog
                | Action::ManageBackups
                | Action::ManageDevices
                | Action::HandOverHost
                | Action::DeleteAnySharedMemo,
            ) => false,
            (Role::Staff, _) => true,
            (
                Role::TempStaff,
                Action::EditMembers | Action::TakeApplications | Action::WriteSharedMemos,
            ) => true,
            (Role::TempStaff | Role::ReadOnly, _) => false,
        }
    }
}

#[cfg(test)]
mod tests;
