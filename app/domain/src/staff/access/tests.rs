use super::*;

#[test]
fn br_k3_role_table() {
    use Action::*;
    let all = [
        View,
        EditMembers,
        DeleteMembers,
        EditCourses,
        EditReferenceData,
        TakeApplications,
        OverrideRules,
        AssignPriority,
        RunLottery,
        RecordWithdrawals,
        CorrectWithdrawals,
        ExportRawRoster,
        ExportAttendanceSheet,
        EditOrganization,
        ManagePriorityReasons,
        ManageStaff,
        ViewAccessLog,
        ManageBackups,
        WriteSharedMemos,
        DeleteAnySharedMemo,
    ];
    let allowed = |role: Role| -> Vec<Action> {
        all.into_iter().filter(|action| role.can(*action)).collect()
    };

    assert_eq!(allowed(Role::Admin), all);
    assert_eq!(
        allowed(Role::Staff),
        [
            View,
            EditMembers,
            DeleteMembers,
            EditCourses,
            EditReferenceData,
            TakeApplications,
            OverrideRules,
            AssignPriority,
            RunLottery,
            RecordWithdrawals,
            ExportRawRoster,
            ExportAttendanceSheet,
            WriteSharedMemos
        ]
    );
    assert_eq!(
        allowed(Role::TempStaff),
        [View, EditMembers, TakeApplications, WriteSharedMemos]
    );
    assert_eq!(allowed(Role::ReadOnly), [View]);
}

#[test]
fn role_code_round_trips() {
    for role in Role::ALL {
        assert_eq!(Role::from_code(role.code()), Some(role));
    }
    assert_eq!(Role::from_code("boss"), None);
}
