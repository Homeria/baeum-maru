import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSession, subscribeSession } from "../api/session";
import { ToastProvider } from "../components/overlay/ToastProvider";
import { useToast } from "../components/overlay/useToast";
import { SplitAuthLayout } from "../components/shell/SplitAuthLayout";
import { NoticeBanner } from "../components/surface/NoticeBanner";
import {
  startupState,
  BrokenDbPage,
  StartupProblemPage,
} from "../features/gate/broken-db";
import { HandedOverPage, HandingOverPage } from "../features/gate/handover";
import { RemoteGate } from "../features/gate/remote";
import { ChooseRunModePage, useRunMode } from "../features/gate/run-mode";
import { StaffFlow } from "./StaffFlow";

/**
 * 앱의 첫 갈림길: 실행 모드 고르기, 다른 PC에 접속, DB 복원 중 하나를 거쳐 로그인으로 간다.
 *
 * 맨 먼저 이 PC의 실행 모드를 앱에 묻는다(ADR 0021).
 * - 아직 고르지 않았으면 고르게 한다.
 * - 접속 모드면 호스트 주소와 기기 승인을 거친다(ADR 0004, BR-K15).
 * - 호스트를 넘기는 중이거나 넘겼으면 그 화면만 보여 준다(BR-H1). 서버가 없어 로그인하지 않는다.
 * - 호스트면 DB를 쓸 수 있는지 묻는다(ADR 0011). 깨졌으면 로그인 없이 복원 화면을 띄운다.
 */
export function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}

function AppContent() {
  const toast = useToast();
  const prevSessionRef = useRef(getSession());

  useEffect(() => {
    return subscribeSession(() => {
      const next = getSession();
      const prev = prevSessionRef.current;
      // 로그아웃·세션 만료·다른 직원 로그인 시 회원 이름이 든 토스트·알림 모달 줄을 모두 비운다
      const ended = prev !== null && next === null;
      const switchedStaff =
        prev !== null &&
        next !== null &&
        (prev.token !== next.token || prev.staff.id !== next.staff.id);
      if (ended || switchedStaff) {
        toast.clearAll();
      }
      prevSessionRef.current = next;
    });
  }, [toast]);

  const runMode = useRunMode();
  // 앱에 묻지 못했으면(예: 앱 밖 브라우저) 호스트로 본다
  const host = runMode.data?.mode === "host" || runMode.isError;
  const startup = useQuery({
    queryKey: ["startupState"],
    queryFn: startupState,
    enabled: host,
    staleTime: Infinity,
  });

  if (runMode.isPending) {
    return (
      <SplitAuthLayout
        panelTitle="앱 준비"
        panelDescription="실행 환경을 확인하고 있습니다."
        cardTitle="앱을 준비하는 중"
      >
        <NoticeBanner message="앱을 준비하는 중…" />
      </SplitAuthLayout>
    );
  }
  if (runMode.data !== undefined && runMode.data.mode === null) {
    return <ChooseRunModePage />;
  }
  if (runMode.data?.mode === "handing_over") {
    return <HandingOverPage />;
  }
  if (runMode.data?.mode === "handed_over") {
    return <HandedOverPage />;
  }
  if (runMode.data?.mode === "remote") {
    return (
      <RemoteGate leftoverData={runMode.data.leftoverData}>
        <StaffFlow />
      </RemoteGate>
    );
  }
  if (startup.isPending) {
    return (
      <SplitAuthLayout
        panelTitle="데이터 확인"
        panelDescription="저장된 데이터를 안전하게 열 수 있는지 확인하고 있습니다."
        cardTitle="데이터를 확인하는 중"
      >
        <NoticeBanner message="데이터를 확인하는 중…" />
      </SplitAuthLayout>
    );
  }
  if (startup.data !== undefined && startup.data.state !== "ready") {
    return startup.data.state === "broken" ? (
      <BrokenDbPage startup={startup.data} />
    ) : (
      <StartupProblemPage state={startup.data.state} />
    );
  }
  return <StaffFlow />;
}
