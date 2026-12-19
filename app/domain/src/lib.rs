//! 배움마루 업무 규칙(`docs/domain/BUSINESS_RULES.md`).
//!
//! ADR 0006: DB, 서버, 화면을 모르는 순수한 코드만 둔다. 개념 폴더의 지도와 의존 방향은
//! `app/domain/README.md`, 나누는 규칙은 ADR 0025에 있다.

// [docs/conventions.md]: 공개 항목은 문서 주석 필수
#![warn(missing_docs, clippy::missing_errors_doc, clippy::missing_panics_doc)]

mod application;
mod course;
mod device;
mod handover;
mod instructor;
mod lottery;
mod member;
mod organization;
mod priority;
mod recovery_code;
mod room;
mod roster;
mod shared;
mod shared_memo;
mod staff;
mod subject;
mod term;
mod waitlist;

pub use application::{
    ApplicationRule, CourseForRules, Reason, ReasonError, RuleViolation, check_application,
};
pub use course::{
    BatchConflict, BatchConflictKind, Capacity, ClassTime, CourseError, CourseInput, CourseNumber,
    Enrollment, LevelName, NewCourse, Schedule, ScheduleInput, SectionName, find_batch_conflicts,
    weekday_from_number,
};
pub use device::{
    APPROVAL_WINDOW, ApprovalCode, ApprovalCommitment, ApprovalExchangeError, ApprovalNonce,
    CertificateFingerprint, DeviceError, DeviceName, approval_time_left,
};
pub use handover::{DataBundleId, DataBundleIdError, HostCheck, HostIdentity, check_host};
pub use instructor::{
    InstructorError, InstructorInput, InstructorMemo, InstructorName, NewInstructor,
};
pub use lottery::{
    Allocation, LotteryDraw, LotterySeed, LotteryVersion, OverCapacity, allocate, draw_lottery,
};
pub use member::{Gender, MemberError, MemberInput, MemberName, MemberNo, NewMember};
pub use organization::{OrganizationError, OrganizationName};
pub use priority::{NewPriorityReason, PriorityError, PriorityMethod, PriorityReasonName};
pub use recovery_code::RecoveryCode;
pub use room::{BuildingName, Floor, NewRoom, RoomError, RoomInput, RoomName};
pub use roster::{
    MaskChar, RosterChoice, RosterColumn, RosterError, RosterKind, RosterSpec, mask_member_no,
    mask_name, mask_phone_number, masked_birth_date,
};
pub use shared::{InvalidPhoneNumber, Personal, PhoneNumber, format_phone_number};
pub use shared_memo::{SharedMemoContent, SharedMemoError};
pub use staff::{
    ACCOUNT_LOCK, Action, FailedPin, MAX_FAILED_PINS, NewStaff, Pin, PinRefusal, Role, SCREEN_LOCK,
    StaffError, StaffInput, StaffName, StaffProfile, is_account_locked, is_screen_locked,
    is_valid_on, record_failed_pin,
};
pub use subject::{CategoryName, NewSubject, SubjectError, SubjectInput, SubjectName};
pub use term::{
    ApplicationRules, MaxApplications, NewTerm, TermError, TermInput, TermName, TermPeriod,
};
pub use waitlist::{
    AdditionalOutcome, ContactResult, Waiting, WithdrawnFrom, additional_outcome, contact_turns,
    open_seats,
};
