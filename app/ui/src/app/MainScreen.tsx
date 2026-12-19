import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Session } from "../api/session";
import { useToast, useToastAudience } from "../components/overlay/useToast";
import {
  AppShell,
  type AppShellNavSection,
} from "../components/shell/AppShell";
import {
  StatusBandList,
  type StatusBandItem,
} from "../components/shell/StatusBand";
import { Button } from "../components/ui/Button";
import { StatusPill } from "../components/ui/StatusPill";
import {
  can,
  type Action,
  SignedInStaff,
  ViewOnlyNotice,
} from "../features/gate/auth";
import { useIsHostPc } from "../features/gate/run-mode";
import { ApplicationsPage } from "../features/workspace/applications";
import { listBackups } from "../features/workspace/backups";
import { useChangeNotices } from "./changes/useChangeNotices";
import {
  CoursesPage,
  CourseViewToggle,
  type CourseView,
} from "../features/workspace/courses";
import { useOpenRequestCount } from "../features/workspace/devices";
import { HostStatus } from "./host/HostStatus";
import { IntakePage } from "../features/workspace/intake";
import { MembersPage } from "../features/workspace/members";
import { ReferenceDataPage } from "../features/workspace/reference-data";
import { SelectionResultsPage } from "../features/workspace/selection-results";
import { SelectionPage } from "../features/workspace/selection";
import { SharedMemosPage } from "../features/workspace/shared-memos";
import {
  StaffAdminPage,
  type StaffAdminTab,
} from "../features/workspace/staff";
import {
  OrganizationEditButton,
  OrganizationNameDialog,
} from "./OrganizationNameDialog";
import { SystemPage, type SystemTab } from "./SystemPage";
import { TermsScreen } from "./TermsScreen";

type MenuKey =
  | "members"
  | "courses"
  | "applications"
  | "intake"
  | "selection"
  | "selectionResults"
  | "sharedMemos"
  | "terms"
  | "referenceData"
  | "staff"
  | "system";

const MENU_TITLES: Record<MenuKey, string> = {
  members: "회원",
  courses: "강좌",
  applications: "신청",
  intake: "신규 접수",
  selection: "추첨",
  selectionResults: "선발 결과",
  sharedMemos: "공용 메모",
  terms: "학기",
  referenceData: "기초 정보",
  staff: "직원 관리",
  system: "기기·백업",
};

/** 탭별 주 편집 권한. 권한이 없으면 머리줄에 조회 전용 꼬리표를 띄운다. */
const MENU_EDIT_ACTION: Partial<Record<MenuKey, Action>> = {
  members: "editMembers",
  courses: "editCourses",
  applications: "takeApplications",
  selection: "runLottery",
  selectionResults: "recordWithdrawals",
  sharedMemos: "writeSharedMemos",
  terms: "editCourses",
  referenceData: "editReferenceData",
};

/** {@link MainScreen}의 속성. */
export interface MainScreenProps {
  session: Session;
  /** 왼쪽 메뉴 위쪽에 보여 줄 기관 이름. 없으면 배움마루만 보여 준다. */
  organizationName?: string | null;
}

/** 로그인한 뒤의 메인 화면: 왼쪽 남색 메뉴, 작업 영역, 토스트 알림. */
export function MainScreen({ session, organizationName }: MainScreenProps) {
  const toast = useToast();
  const [menu, setMenu] = useState<MenuKey>("members");
  const [courseLandingTermId, setCourseLandingTermId] = useState<number | null>(
    null,
  );
  const [courseView, setCourseView] = useState<CourseView>("list");
  const [audienceMode, setAudienceMode] = useState(false);
  const [staffTab, setStaffTab] = useState<StaffAdminTab>("staff");
  const [systemTab, setSystemTab] = useState<SystemTab>("devices");
  const [editingOrganization, setEditingOrganization] = useState(false);
  const [dismissedRequestCount, setDismissedRequestCount] = useState<
    number | null
  >(null);
  const [dismissedBackupAt, setDismissedBackupAt] = useState<string | null>(
    null,
  );

  const role = session.staff.role;
  const canIntake = can(role, "editMembers") && can(role, "takeApplications");
  const canRunLottery = can(role, "runLottery");
  const canEditOrganization = can(role, "editOrganization");
  const manageStaff = can(role, "manageStaff");
  const manageDevices = can(role, "manageDevices");
  const manageBackups = can(role, "manageBackups");
  const manageSystem = manageDevices || manageBackups;
  const host = useIsHostPc();
  // BR-K15: 새 기기 승인은 관리자가 호스트 PC에서 한다
  const approvesDevices = host && manageDevices && !session.locked;
  // ADR 0008: 다른 PC가 바꾼 내용을 바로 다시 받는다. 잠긴 동안에는 받지 않는다
  const connection = useChangeNotices(!session.locked);
  const openRequests = useOpenRequestCount(approvesDevices);

  const backups = useQuery({
    queryKey: ["backups"],
    queryFn: listBackups,
    enabled: manageBackups && !session.locked,
    staleTime: 60 * 1000,
  });

  const sections: readonly AppShellNavSection<MenuKey>[] = [
    {
      label: "수강 사무",
      items: [
        { key: "members", label: "회원" },
        { key: "courses", label: "강좌" },
        { key: "applications", label: "신청" },
        ...(canIntake ? [{ key: "intake" as const, label: "신규 접수" }] : []),
        { key: "selection", label: "추첨" },
        { key: "selectionResults", label: "선발 결과" },
      ],
    },
    {
      label: "기관 운영",
      items: [
        { key: "sharedMemos", label: "공용 메모" },
        { key: "terms", label: "학기" },
        { key: "referenceData", label: "기초 정보" },
        ...(manageStaff ? [{ key: "staff" as const, label: "직원 관리" }] : []),
        ...(manageSystem
          ? [
              {
                key: "system" as const,
                label: "기기·백업",
                badge:
                  openRequests > 0 ? (
                    <StatusPill tone="primary">{openRequests}</StatusPill>
                  ) : undefined,
              },
            ]
          : []),
      ],
    },
  ];

  const lastFailure = backups.data?.lastFailure ?? null;
  const statusBands: StatusBandItem[] = [];

  if (connection === "lost") {
    statusBands.push({
      id: "connection-lost",
      tone: "error",
      label: "연결 끊김",
      message:
        "호스트와 연결이 끊겼습니다. 다시 연결하는 중입니다. 그동안 다른 PC가 바꾼 내용은 화면에 보이지 않습니다.",
    });
  }

  if (
    !audienceMode &&
    approvesDevices &&
    openRequests > 0 &&
    dismissedRequestCount !== openRequests
  ) {
    statusBands.push({
      id: "device-requests",
      tone: "info",
      label: "기기 승인 요청",
      message: `승인을 기다리는 기기가 ${openRequests}대 있습니다.`,
      actionLabel: "확인하기",
      onAction: () => {
        setMenu("system");
        setSystemTab("devices");
      },
      onDismiss: () => setDismissedRequestCount(openRequests),
    });
  }

  if (
    !audienceMode &&
    manageBackups &&
    !session.locked &&
    lastFailure !== null &&
    dismissedBackupAt !== lastFailure.at
  ) {
    statusBands.push({
      id: "backup-failure",
      tone: "error",
      label: "백업 실패",
      message: "최근 백업을 하지 못했습니다. 백업 상태를 확인해 주세요.",
      actionLabel: "확인하기",
      onAction: () => {
        setMenu("system");
        setSystemTab("backups");
      },
      onDismiss: () => setDismissedBackupAt(lastFailure.at),
    });
  }

  useToastAudience(audienceMode);

  const editAction = MENU_EDIT_ACTION[menu];
  const isViewOnly = editAction !== undefined && !can(role, editAction);

  return (
    <>
      <AppShell
        sections={sections}
        selected={menu}
        onSelect={(next) => {
          if (next !== "courses") {
            setCourseLandingTermId(null);
          }
          if (next !== "selection") {
            setAudienceMode(false);
          }
          setMenu(next);
        }}
        pageTitle={MENU_TITLES[menu]}
        headerStatus={isViewOnly ? <ViewOnlyNotice /> : undefined}
        statusBands={
          <StatusBandList items={statusBands} floating={audienceMode} />
        }
        headerActions={
          menu === "courses" ? (
            <CourseViewToggle value={courseView} onChange={setCourseView} />
          ) : menu === "selection" ? (
            !host ? (
              <StatusPill tone="neutral">
                접속 PC · 추첨과 마감은 호스트 PC에서만 실행합니다
              </StatusPill>
            ) : canRunLottery ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setAudienceMode(true)}
              >
                참관 모드로 크게 보기
              </Button>
            ) : undefined
          ) : undefined
        }
        organizationName={organizationName}
        organizationAction={
          canEditOrganization ? (
            <OrganizationEditButton
              organizationName={organizationName}
              onClick={() => setEditingOrganization(true)}
            />
          ) : undefined
        }
        hostStatus={<HostStatus connection={connection} />}
        sidebarFooter={<SignedInStaff session={session} />}
        locked={session.locked}
      >
        {menu === "members" ? (
          <MembersPage />
        ) : menu === "courses" ? (
          <CoursesPage
            key={
              courseLandingTermId !== null
                ? `term-${courseLandingTermId}`
                : "courses"
            }
            initialTermId={courseLandingTermId}
            view={courseView}
            onViewChange={setCourseView}
          />
        ) : menu === "applications" ? (
          <ApplicationsPage />
        ) : menu === "intake" && canIntake ? (
          <IntakePage />
        ) : menu === "selection" ? (
          <SelectionPage
            isHost={host}
            canRunLottery={canRunLottery}
            audienceMode={audienceMode}
            onAudienceModeChange={setAudienceMode}
          />
        ) : menu === "selectionResults" ? (
          <SelectionResultsPage />
        ) : menu === "sharedMemos" ? (
          <SharedMemosPage />
        ) : menu === "terms" ? (
          <TermsScreen
            onTermCreated={(termId, notice) => {
              toast.ok(notice);
              setCourseLandingTermId(termId);
              setMenu("courses");
            }}
          />
        ) : menu === "referenceData" ? (
          <ReferenceDataPage />
        ) : menu === "staff" && manageStaff ? (
          <StaffAdminPage activeTab={staffTab} onTabChange={setStaffTab} />
        ) : menu === "system" && manageSystem ? (
          <SystemPage
            activeTab={systemTab}
            onTabChange={setSystemTab}
            openRequestCount={approvesDevices ? openRequests : 0}
          />
        ) : null}
      </AppShell>

      {canEditOrganization && editingOrganization && (
        <OrganizationNameDialog
          initialName={organizationName ?? ""}
          isFirstSet={!organizationName}
          onClose={() => setEditingOrganization(false)}
        />
      )}
    </>
  );
}
