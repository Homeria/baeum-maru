import { useState } from "react";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import { useToast } from "../../../components/overlay/useToast";
import type { ToastMessage } from "../../../lib/toastMessage";
import { useCan } from "../../gate/auth";
import { MemberForm } from "./MemberForm";
import { MemberList } from "./MemberList";
import styles from "./MembersPage.module.css";

type MemberDialogState =
  null | { mode: "create" } | { mode: "edit"; member: MemberListItem };

/**
 * 회원 탭. 전체 폭 검색·목록 표를 보여 주고, 추가와 정보 고치기는 모달 대화상자에서 처리한다.
 *
 * 회원을 바꿀 수 없는 역할(BR-K3)에게는 추가·고치기 동작을 숨긴다.
 */
export function MembersPage() {
  const toast = useToast();
  const [dialog, setDialog] = useState<MemberDialogState>(null);
  const canEdit = useCan("editMembers");

  const openCreate = () => {
    setDialog({ mode: "create" });
  };

  const openEdit = (_id: number, member: MemberListItem) => {
    if (!canEdit) {
      return;
    }
    setDialog({ mode: "edit", member });
  };

  const finish = (nextNotice: ToastMessage) => {
    toast.ok(nextNotice);
    setDialog(null);
  };

  const closeDialog = () => {
    setDialog(null);
  };

  const selectedId = dialog?.mode === "edit" ? dialog.member.id : null;

  return (
    <div className={styles.page}>
      <MemberList
        selectedId={selectedId}
        canEdit={canEdit}
        onSelect={canEdit ? openEdit : undefined}
        onCreate={canEdit ? openCreate : undefined}
      />

      {canEdit && dialog?.mode === "create" && (
        <MemberForm onSaved={finish} onClose={closeDialog} />
      )}
      {canEdit && dialog?.mode === "edit" && (
        <MemberForm
          key={dialog.member.id}
          editing={dialog.member}
          onSaved={finish}
          onDeleted={finish}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}
