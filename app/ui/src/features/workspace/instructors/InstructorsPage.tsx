import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { useCan } from "../../gate/auth";
import { listInstructors } from "./api";
import { InstructorForm } from "./InstructorForm";
import { InstructorList } from "./InstructorList";
import styles from "./InstructorsPage.module.css";

type InstructorDrawerState =
  null | { mode: "create" } | { mode: "edit"; id: number };

/** {@link InstructorsPage}의 속성. */
export interface InstructorsPageProps {
  /** 최근 학기의 강사별 강좌 수. 학기가 없으면 열을 숨긴다. */
  termCourseSummary?: {
    termName: string;
    counts: ReadonlyMap<number, number>;
  };
}

/**
 * 강사 목록. 전체 폭 표를 보여 주고, 등록과 고치기는 모달 대화상자에서 처리한다.
 *
 * 기초 정보를 바꿀 수 없는 역할(BR-K3)에게는 추가·고치기 버튼을 숨긴다.
 */
export function InstructorsPage({
  termCourseSummary,
}: InstructorsPageProps = {}) {
  const instructors = useQuery({
    queryKey: ["instructors"],
    queryFn: listInstructors,
  });
  const [drawer, setDrawer] = useState<InstructorDrawerState>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canEdit = useCan("editReferenceData");

  const selectedId = drawer?.mode === "edit" ? drawer.id : null;
  const selected =
    instructors.data?.items.find(
      (instructor) => instructor.id === selectedId,
    ) ?? null;

  const finish = (nextNotice: string) => {
    setNotice(nextNotice);
    setDrawer(null);
  };

  return (
    <div className={styles.page}>
      {notice && <NoticeBanner message={notice} />}
      <InstructorList
        instructors={instructors}
        selectedId={selectedId}
        canEdit={canEdit}
        termCourseSummary={termCourseSummary}
        onSelect={(id) => {
          setNotice(null);
          setDrawer({ mode: "edit", id });
        }}
        onCreate={() => {
          setNotice(null);
          setDrawer({ mode: "create" });
        }}
      />

      {canEdit && drawer !== null && instructors.data && (
        <InstructorForm
          key={drawer.mode === "edit" ? drawer.id : "new"}
          editing={drawer.mode === "edit" ? (selected ?? undefined) : undefined}
          onSaved={finish}
          onDeleted={finish}
          onClose={() => setDrawer(null)}
        />
      )}
    </div>
  );
}
