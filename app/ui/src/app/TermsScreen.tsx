import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { TermResponse } from "../api/generated/TermResponse";
import { TermSetupDialog } from "../features/workspace/courses";
import {
  instructorLabelsById,
  listInstructors,
} from "../features/workspace/instructors";
import { hasSeveralBuildings, listRooms } from "../features/workspace/rooms";
import { TermsPage } from "../features/workspace/terms";
import type { ToastMessage } from "../lib/toastMessage";

/** {@link TermsScreen}의 속성. */
export interface TermsScreenProps {
  /** 새 학기 준비를 마치면 만든 학기를 고른 채 강좌 화면으로 이동한다. */
  onTermCreated: (termId: number, notice: ToastMessage) => void;
}

/**
 * 학기 화면과 새 학기 준비 마법사를 잇는 앱 껍질 화면.
 *
 * `workspace/terms`와 `workspace/courses` 사이의 순환 의존을 막기 위해 `app/`에서 둘을 묶는다(ADR 0028).
 */
export function TermsScreen({ onTermCreated }: TermsScreenProps) {
  const [setupTerms, setSetupTerms] = useState<readonly TermResponse[] | null>(
    null,
  );
  const open = setupTerms !== null;

  const rooms = useQuery({
    queryKey: ["rooms"],
    queryFn: listRooms,
    enabled: open,
  });
  const instructors = useQuery({
    queryKey: ["instructors"],
    queryFn: listInstructors,
    enabled: open,
  });

  const showBuilding = rooms.data
    ? hasSeveralBuildings(rooms.data.items)
    : false;
  const instructorLabels = instructors.data
    ? instructorLabelsById(instructors.data.items)
    : undefined;

  return (
    <>
      <TermsPage onStartSetup={(items) => setSetupTerms(items)} />

      {setupTerms !== null && (
        <TermSetupDialog
          terms={setupTerms}
          showBuilding={showBuilding}
          instructorLabels={instructorLabels}
          onCompleted={(termId, notice) => {
            setSetupTerms(null);
            onTermCreated(termId, notice);
          }}
          onCancel={() => setSetupTerms(null)}
        />
      )}
    </>
  );
}
