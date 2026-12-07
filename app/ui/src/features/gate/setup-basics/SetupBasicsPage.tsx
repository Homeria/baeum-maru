import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { APP_VERSION } from "../../../api/client";
import {
  SplitAuthLayout,
  type SplitAuthStep,
} from "../../../components/shell/SplitAuthLayout";
import { Card } from "../../../components/surface/Card";
import { Button } from "../../../components/ui/Button";
import { listPriorityReasons } from "../../workspace/priority-reasons";
import { listRooms } from "../../workspace/rooms";
import { listSubjects } from "../../workspace/subjects";
import { PriorityReasonsCard } from "./PriorityReasonsCard";
import { RoomsStep } from "./RoomsStep";
import { SubjectsCard } from "./SubjectsCard";
import styles from "./SetupBasicsPage.module.css";

type BasicsStep = "rooms" | "subjects" | "priorityReasons";

const STEP_NUMBERS: Record<BasicsStep, number> = {
  rooms: 3,
  subjects: 4,
  priorityReasons: 5,
};

/** {@link SetupBasicsPage}의 속성. */
export interface SetupBasicsPageProps {
  /** 기초 정보 미리 넣기를 끝내거나 건너뛰기를 눌렀다. */
  onDone: () => void;
}

/**
 * 호스트 첫 실행 3~5단계: 기초 정보 미리 넣기(강의실 → 과목 → 우선 배정 사유).
 *
 * 기존 `/api/rooms`, `/api/subjects`, `/api/priority-reasons` API로 즉시 저장·삭제한다.
 * 선택 단계라서 어느 화면에서든 "건너뛰고 바로 시작"으로 메인 화면에 바로 들어갈 수 있다.
 */
export function SetupBasicsPage({ onDone }: SetupBasicsPageProps) {
  const [step, setStep] = useState<BasicsStep>("rooms");
  const stepRegionRef = useRef<HTMLDivElement>(null);
  const rooms = useQuery({ queryKey: ["rooms"], queryFn: listRooms });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: listSubjects });
  const reasons = useQuery({
    queryKey: ["priority-reasons"],
    queryFn: listPriorityReasons,
  });

  const roomItems = rooms.data?.items ?? [];
  const subjectItems = subjects.data?.items ?? [];
  const reasonItems = reasons.data?.items ?? [];

  const goStep = (next: BasicsStep) => {
    setStep(next);
    queueMicrotask(() => {
      stepRegionRef.current?.focus();
    });
  };

  const stepNumber = STEP_NUMBERS[step];
  const steps: readonly SplitAuthStep[] = [
    { label: "기관·관리자 등록", status: "done" },
    { label: "복구 코드 보관", status: "done" },
    {
      label: "강의실 등록",
      status: step === "rooms" ? "current" : "done",
    },
    {
      label: "과목 등록",
      status:
        step === "rooms"
          ? "upcoming"
          : step === "subjects"
            ? "current"
            : "done",
    },
    {
      label: "우선 배정 사유 등록",
      status: step === "priorityReasons" ? "current" : "upcoming",
    },
  ];

  return (
    <SplitAuthLayout
      panelTitle={`초기 설정 (${stepNumber} / 5)`}
      panelDescription="나중에 기초 정보에서 언제든 추가하거나 고칠 수 있습니다."
      steps={steps}
      panelFooter={`호스트 PC · ${APP_VERSION}`}
      frameless
    >
      <div ref={stepRegionRef} tabIndex={-1} className={styles.stepRegion}>
        {step === "rooms" && (
          <RoomsStep
            rooms={roomItems}
            loading={rooms.isPending}
            error={rooms.error?.message ?? null}
            onRetry={() => void rooms.refetch()}
          />
        )}
        {step === "subjects" && (
          <SubjectsCard
            subjects={subjectItems}
            loading={subjects.isPending}
            error={subjects.error?.message ?? null}
            onRetry={() => void subjects.refetch()}
          />
        )}
        {step === "priorityReasons" && (
          <PriorityReasonsCard
            reasons={reasonItems}
            loading={reasons.isPending}
            error={reasons.error?.message ?? null}
            onRetry={() => void reasons.refetch()}
          />
        )}
      </div>

      <Card>
        <div
          className={[
            styles.footerBar,
            step === "rooms" ? styles.footerBarEnd : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {step === "rooms" && (
            <div className={styles.footerRight}>
              <Button variant="secondary" onClick={onDone}>
                건너뛰고 바로 시작
              </Button>
              <Button variant="primary" onClick={() => goStep("subjects")}>
                다음: 과목 &gt;
              </Button>
            </div>
          )}
          {step === "subjects" && (
            <>
              <Button variant="secondary" onClick={() => goStep("rooms")}>
                &lt; 이전: 강의실
              </Button>
              <div className={styles.footerRight}>
                <Button variant="secondary" onClick={onDone}>
                  건너뛰고 바로 시작
                </Button>
                <Button
                  variant="primary"
                  onClick={() => goStep("priorityReasons")}
                >
                  다음: 우선 배정 사유 &gt;
                </Button>
              </div>
            </>
          )}
          {step === "priorityReasons" && (
            <>
              <Button variant="secondary" onClick={() => goStep("subjects")}>
                &lt; 이전: 과목
              </Button>
              <div className={styles.footerRight}>
                <Button variant="secondary" onClick={onDone}>
                  건너뛰고 바로 시작
                </Button>
                <Button variant="primary" onClick={onDone}>
                  설정 마치고 시작하기
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
    </SplitAuthLayout>
  );
}
