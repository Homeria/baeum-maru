import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { useCan } from "../../gate/auth";
import { courseName, listCourses, listCourseStatuses } from "../courses";
import { currentTerm, listTerms, TermBar } from "../terms";
import { CourseResultBoard } from "./CourseResultBoard";
import {
  closedCoursesFrom,
  courseResultBadge,
  courseResultMeta,
  courseScheduleSubtitle,
  filterClosedCourses,
  totalOpenSeats,
  type ResultFilter,
} from "./resultsData";
import { RosterExportDialog } from "./RosterExportDialog";
import styles from "./SelectionResultsPage.module.css";

/**
 * 선발 결과 탭. 선발을 마감한 강좌에서 확정·포기·대기자 승격을 처리한다(BR-C2, BR-C3, BR-W).
 *
 * 왼쪽은 필터 칩과 마감 강좌 목록, 오른쪽은 고른 강좌의 당첨자·대기자·(접이식)포기 보드다.
 * 학기를 바꾸면 필터와 고른 강좌를 초기화한다. 위쪽 버튼으로 명단·출석부를 내보낸다(BR-P1).
 */
export function SelectionResultsPage() {
  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [courseId, setCourseId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canExportRaw = useCan("exportRawRoster");
  const canExportAttendance = useCan("exportAttendanceSheet");
  const current = terms.data
    ? currentTerm(terms.data.items, selectedTermId)
    : null;
  const termId = current?.id ?? null;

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
    return (
      <NoticeBanner message="아직 등록된 학기가 없습니다. 학기 탭에서 학기를 먼저 등록해 주세요." />
    );
  }

  const failure = courses.error ?? statuses.error;
  const courseItems = courses.data?.items ?? [];
  const closedCourses =
    courses.data && statuses.data
      ? closedCoursesFrom(courses.data.items, statuses.data.items)
      : [];
  const openSeatsTotal = totalOpenSeats(closedCourses);
  const openSeatsCourseCount = closedCourses.filter(
    (item) => item.summary.openSeats > 0,
  ).length;
  const unconfirmedCourseCount = closedCourses.filter(
    (item) => item.summary.unconfirmed > 0,
  ).length;
  const activeFilter: ResultFilter =
    !current.confirmationRequired && filter === "unconfirmed" ? "all" : filter;
  const visibleCourses = filterClosedCourses(closedCourses, activeFilter);
  const chosen =
    visibleCourses.find((item) => item.course.id === courseId) ??
    visibleCourses[0] ??
    null;

  const buildings = new Set(
    courseItems.flatMap((course) =>
      course.schedules
        .map((schedule) => schedule.room?.building)
        .filter((building): building is string => Boolean(building)),
    ),
  );
  const showBuilding = buildings.size > 1;

  return (
    <div className={styles.page}>
      <TermBar
        terms={terms.data.items}
        current={current}
        onSelect={(id) => {
          setSelectedTermId(id);
          setFilter("all");
          setCourseId(null);
          setNotice(null);
        }}
        notice={null}
        onNotice={() => undefined}
        canEdit={false}
        showActions={false}
        compactMeta
        summary={
          closedCourses.length > 0 ? (
            <StatusPill tone="primary">
              선발 마감 {closedCourses.length}개 · 빈자리 {openSeatsTotal}개
            </StatusPill>
          ) : undefined
        }
        actions={
          <Button
            variant="primary"
            // 마감한 강좌가 없으면 만들 명단이 없음(BR-P1)
            disabled={closedCourses.length === 0}
            onClick={() => {
              setNotice(null);
              setExporting(true);
            }}
          >
            명단·출석부 내보내기
          </Button>
        }
      />

      {notice && <NoticeBanner message={notice} />}

      {exporting && (
        <RosterExportDialog
          termId={current.id}
          termName={current.name}
          canExportRaw={canExportRaw}
          canExportAttendance={canExportAttendance}
          confirmationRequired={current.confirmationRequired}
          onSaved={(path) => {
            setExporting(false);
            setNotice(`저장했습니다: ${path}`);
          }}
          onCancel={() => setExporting(false)}
        />
      )}

      {failure ? (
        <NoticeBanner
          tone="error"
          message={failure.message}
          actionLabel="다시 해 보기"
          onAction={() => {
            void courses.refetch();
            void statuses.refetch();
          }}
        />
      ) : courses.data && statuses.data ? (
        <div className={styles.content}>
          <Card padding="none">
            <div
              className={styles.filterBar}
              role="group"
              aria-label="강좌 필터"
            >
              <button
                type="button"
                className={[
                  styles.filterChip,
                  activeFilter === "all" ? styles.filterChipActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-pressed={activeFilter === "all"}
                onClick={() => setFilter("all")}
              >
                전체
              </button>
              <button
                type="button"
                className={[
                  styles.filterChip,
                  styles.filterChipTurn,
                  activeFilter === "open_seats"
                    ? styles.filterChipTurnActive
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-pressed={activeFilter === "open_seats"}
                onClick={() => setFilter("open_seats")}
              >
                빈자리 {openSeatsCourseCount}
              </button>
              {current.confirmationRequired && (
                <button
                  type="button"
                  className={[
                    styles.filterChip,
                    activeFilter === "unconfirmed"
                      ? styles.filterChipActive
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-pressed={activeFilter === "unconfirmed"}
                  onClick={() => setFilter("unconfirmed")}
                >
                  미확정 {unconfirmedCourseCount}
                </button>
              )}
            </div>

            {closedCourses.length === 0 ? (
              <div className={styles.emptyWrap}>
                <NoticeBanner message="선발을 마감한 강좌가 없습니다. 추첨 탭에서 추첨하고 마감하면 여기에 나옵니다." />
              </div>
            ) : visibleCourses.length === 0 ? (
              <p className={styles.listEmpty}>조건에 맞는 강좌가 없습니다.</p>
            ) : (
              <ul className={styles.courseList} aria-label="마감한 강좌 목록">
                {visibleCourses.map(({ course, summary }) => {
                  const active = chosen?.course.id === course.id;
                  const badge = courseResultBadge(
                    summary,
                    current.confirmationRequired,
                  );
                  return (
                    <li key={course.id}>
                      <button
                        type="button"
                        className={[
                          styles.courseButton,
                          active ? styles.courseButtonSelected : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        aria-current={active ? "true" : undefined}
                        onClick={() => setCourseId(course.id)}
                      >
                        <div className={styles.courseButtonTop}>
                          <span
                            className={[
                              styles.courseButtonName,
                              active ? styles.courseButtonNameSelected : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {courseName(course)}
                          </span>
                          <StatusPill tone={badge.tone}>
                            {badge.label}
                          </StatusPill>
                        </div>
                        {course.capacity !== null && (
                          <span className={styles.courseButtonMeta}>
                            {courseResultMeta(course.capacity, summary)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {chosen ? (
            <CourseResultBoard
              // 강좌를 바꾸면 검색 칸과 필터·포기 열 상태를 새로 시작
              key={chosen.course.id}
              courseId={chosen.course.id}
              courseName={courseName(chosen.course)}
              courseSubtitle={courseScheduleSubtitle(
                chosen.course,
                showBuilding,
              )}
              confirmationRequired={current.confirmationRequired}
            />
          ) : (
            <Card>
              <NoticeBanner
                message={
                  closedCourses.length === 0
                    ? "선발을 마감한 강좌가 생기면 여기서 확정, 포기, 대기자 승격을 처리합니다."
                    : "다른 필터를 고르거나 왼쪽에서 강좌를 선택해 주세요."
                }
              />
            </Card>
          )}
        </div>
      ) : (
        <NoticeBanner message="강좌를 불러오는 중입니다…" />
      )}
    </div>
  );
}
