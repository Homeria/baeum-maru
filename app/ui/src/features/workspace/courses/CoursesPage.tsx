import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { useCan } from "../../gate/auth";
import { listInstructors, instructorLabelsById } from "../instructors";
import { listRooms, hasSeveralBuildings } from "../rooms";
import { listSubjects } from "../subjects";
import { listTerms, TermBar, TermForm, currentTerm } from "../terms";
import { listCourses, listCourseStatuses } from "./api";
import { CourseBatchForm } from "./CourseBatchForm";
import { CourseForm } from "./CourseForm";
import { suggestedCourseDurations, usedTimeRanges } from "./courseFormData";
import { CourseList } from "./CourseList";
import { courseStatusesById, totalApplications } from "./courseStatusData";
import { CourseTimetable } from "./CourseTimetable";
import { CourseViewToggle, type CourseView } from "./CourseViewToggle";
import styles from "./CoursesPage.module.css";

type CourseDrawerState =
  null | { mode: "create" } | { mode: "edit"; id: number };

/** {@link CoursesPage}의 속성. */
export interface CoursesPageProps {
  /** 화면을 열 때 처음 골라 둘 학기 id(예: 학기 탭에서 새 학기 준비를 마친 직후). */
  initialTermId?: number | null;
  /** 화면을 열 때 맨 위에 보여 줄 안내 문구. */
  initialNotice?: string | null;
  /** 외부 머리줄에서 제어하는 보기 방식(`list` | `timetable`). 없으면 페이지 안에서 전환 버튼을 보여 준다. */
  view?: CourseView;
  /** 외부 보기 방식이 바뀔 때 호출된다. */
  onViewChange?: (next: CourseView) => void;
}

/**
 * 강좌 탭. 맨 위에서 학기를 고르고, 목록 보기와 주간 시간표를 오가며 강좌를 관리한다.
 *
 * 처음에는 시작일이 가장 늦은 학기를 보여 준다. 학기가 하나도 없으면 학기 등록 카드부터 띄운다.
 * 학기·강좌를 바꿀 수 없는 역할(BR-K3)에게는 추가·고치기 버튼을 숨긴다.
 */
export function CoursesPage({
  initialTermId = null,
  initialNotice = null,
  view: controlledView,
  onViewChange,
}: CoursesPageProps = {}) {
  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const [selectedId, setSelectedId] = useState<number | null>(initialTermId);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [uncontrolledView, setUncontrolledView] = useState<CourseView>("list");
  const [roomFilter, setRoomFilter] = useState("");
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const canEdit = useCan("editCourses");
  const current = terms.data ? currentTerm(terms.data.items, selectedId) : null;
  const termId = current?.id ?? null;

  const view = controlledView ?? uncontrolledView;
  const setView = (next: CourseView) => {
    if (controlledView === undefined) {
      setUncontrolledView(next);
    }
    onViewChange?.(next);
  };

  const courses = useQuery({
    queryKey: ["courses", termId],
    // enabled가 학기 없을 때 막으므로 0으로 부를 일은 없음
    queryFn: () => listCourses(termId ?? 0),
    enabled: termId !== null,
  });
  const statuses = useQuery({
    queryKey: ["course-statuses", termId],
    queryFn: () => listCourseStatuses(termId ?? 0),
    enabled: termId !== null,
  });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: listSubjects });
  const rooms = useQuery({ queryKey: ["rooms"], queryFn: listRooms });
  const instructors = useQuery({
    queryKey: ["instructors"],
    queryFn: listInstructors,
  });
  const [drawer, setDrawer] = useState<CourseDrawerState>(null);
  const [courseNotice, setCourseNotice] = useState<string | null>(null);

  if (terms.isPending) {
    return <NoticeBanner message="학기를 불러오는 중입니다…" />;
  }
  if (terms.isError) {
    return (
      <NoticeBanner
        tone="error"
        message="학기를 불러오지 못했습니다. 다시 시도해 주세요."
        actionLabel="다시 해 보기"
        onAction={() => void terms.refetch()}
      />
    );
  }

  if (!current) {
    if (!canEdit) {
      return (
        <div className={styles.empty}>
          <NoticeBanner message="아직 등록된 학기가 없습니다. 직원이나 관리자에게 등록을 부탁해 주세요." />
        </div>
      );
    }
    return (
      <div className={styles.empty}>
        <Card
          title="새 학기 등록"
          subtitle="강좌를 넣으려면 먼저 학기를 등록해 주세요."
        >
          <TermForm
            onSaved={(id, next) => {
              setNotice(next);
              setSelectedId(id);
            }}
          />
        </Card>
      </div>
    );
  }

  const roomItems = rooms.data?.items ?? [];
  const showBuilding = rooms.data ? hasSeveralBuildings(roomItems) : false;
  const instructorLabels = instructors.data
    ? instructorLabelsById(instructors.data.items)
    : undefined;
  const statusMap = courseStatusesById(statuses.data?.items ?? []);
  const courseCount = courses.data?.items.length ?? 0;
  const applicationTotal = totalApplications(statuses.data?.items ?? []);
  const summary = courses.data
    ? statuses.data
      ? `총 ${courseCount}개 강좌 · 신청 ${applicationTotal}건`
      : `총 ${courseCount}개 강좌`
    : undefined;

  const selectedCourseId = drawer?.mode === "edit" ? drawer.id : null;
  const selectedCourse =
    courses.data?.items.find((course) => course.id === selectedCourseId) ??
    null;

  const closeDrawer = () => setDrawer(null);
  const finishCourse = (nextNotice: string) => {
    setCourseNotice(nextNotice);
    setDrawer(null);
  };

  const openEdit = (id: number) => {
    setCourseNotice(null);
    setDrawer({ mode: "edit", id });
  };
  const openCreate = () => {
    setCourseNotice(null);
    setDrawer({ mode: "create" });
  };

  return (
    <div className={styles.page}>
      {controlledView === undefined && (
        <div className={styles.viewBar}>
          <CourseViewToggle value={view} onChange={setView} />
        </div>
      )}

      <TermBar
        terms={terms.data.items}
        current={current}
        onSelect={(id) => {
          setSelectedId(id);
          setDrawer(null);
          setCourseNotice(null);
        }}
        notice={notice}
        onNotice={setNotice}
        canEdit={false}
        showActions={false}
        compactMeta
        summary={summary}
      />

      {courseNotice && <NoticeBanner message={courseNotice} />}

      {view === "list" ? (
        <CourseList
          courses={courses}
          statuses={statusMap}
          rooms={roomItems}
          showBuilding={showBuilding}
          instructorLabels={instructorLabels}
          roomFilter={roomFilter}
          onRoomFilterChange={setRoomFilter}
          unassignedOnly={unassignedOnly}
          onUnassignedOnlyChange={setUnassignedOnly}
          selectedId={selectedCourseId}
          canEdit={canEdit}
          onSelect={openEdit}
          onCreate={openCreate}
        />
      ) : (
        <CourseTimetable
          courses={courses}
          statuses={statusMap}
          rooms={roomItems}
          showBuilding={showBuilding}
          instructorLabels={instructorLabels}
          roomFilter={roomFilter}
          onRoomFilterChange={setRoomFilter}
          unassignedOnly={unassignedOnly}
          onUnassignedOnlyChange={setUnassignedOnly}
          selectedId={selectedCourseId}
          canEdit={canEdit}
          onSelect={openEdit}
          onCreate={openCreate}
        />
      )}

      {canEdit && drawer !== null && (
        <>
          {subjects.data && rooms.data && instructors.data && courses.data ? (
            drawer.mode === "create" ? (
              <CourseBatchForm
                key={`${current.id}-new`}
                termId={current.id}
                termName={current.name}
                subjects={subjects.data.items}
                rooms={rooms.data.items}
                instructors={instructors.data.items}
                otherCourses={courses.data.items}
                showBuilding={showBuilding}
                usedTimes={usedTimeRanges(courses.data.items)}
                durationPresets={suggestedCourseDurations(courses.data.items)}
                onSaved={finishCourse}
                onClose={closeDrawer}
              />
            ) : (
              <CourseForm
                key={`${current.id}-${drawer.id}`}
                termId={current.id}
                termName={current.name}
                subjects={subjects.data.items}
                rooms={rooms.data.items}
                instructors={instructors.data.items}
                otherCourses={courses.data.items.filter(
                  (course) => course.id !== selectedCourseId,
                )}
                showBuilding={showBuilding}
                usedTimes={usedTimeRanges(courses.data.items)}
                durationPresets={suggestedCourseDurations(courses.data.items)}
                editing={selectedCourse ?? undefined}
                onSaved={finishCourse}
                onDeleted={finishCourse}
                onClose={closeDrawer}
              />
            )
          ) : (
            <ModalDialog
              open
              size="sm"
              title={drawer.mode === "edit" ? "강좌 고치기" : "새 강좌 추가"}
              onClose={closeDrawer}
              footer={<Button onClick={closeDrawer}>닫기</Button>}
            >
              {subjects.isError || rooms.isError || instructors.isError ? (
                <NoticeBanner
                  tone="error"
                  message="과목·강의실·강사 정보를 불러오지 못했습니다."
                  actionLabel="다시 해 보기"
                  onAction={() => {
                    void subjects.refetch();
                    void rooms.refetch();
                    void instructors.refetch();
                  }}
                />
              ) : (
                <NoticeBanner message="과목·강의실·강사 정보를 불러오는 중입니다…" />
              )}
            </ModalDialog>
          )}
        </>
      )}
    </div>
  );
}
