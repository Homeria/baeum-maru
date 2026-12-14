import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import {
  courseName,
  courseStatusesById,
  listCourses,
  listCourseStatuses,
} from "../courses";
import { currentTerm, listTerms, TermBar } from "../terms";
import { AudienceLotteryView } from "./AudienceLotteryView";
import { LotteryBoard } from "./LotteryBoard";
import {
  adjacentCourses,
  isCourseDone,
  lotteryCourseBadge,
  type LotteryListTab,
} from "./selectionData";
import styles from "./SelectionPage.module.css";

/** {@link SelectionPage}의 속성. */
export interface SelectionPageProps {
  /** 호스트 PC에서 열었는지 여부. 접속 PC면 조회 전용 안내를 보여 준다. */
  isHost?: boolean;
  /** 추첨 권한이 있는지 여부. 호스트 PC에서 권한이 있으면 공개 참관 모드를 열 수 있다. */
  canRunLottery?: boolean;
  /** 외부 머리줄에서 제어하는 공개 참관 모드 여부. 없으면 페이지 안에 열기 버튼을 둔다. */
  audienceMode?: boolean;
  /** 공개 참관 모드 열림·닫힘이 바뀔 때 호출된다. */
  onAudienceModeChange?: (open: boolean) => void;
}

/**
 * 추첨 탭. 왼쪽에 마감 전·선발 마감 강좌 목록을 두고, 오른쪽에 고른 강좌의 3열 추첨 보드를 보여 준다.
 */
export function SelectionPage({
  isHost = true,
  canRunLottery = true,
  audienceMode: controlledAudience,
  onAudienceModeChange,
}: SelectionPageProps = {}) {
  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);
  const [tab, setTab] = useState<LotteryListTab | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [shufflingCourseId, setShufflingCourseId] = useState<number | null>(
    null,
  );
  const [uncontrolledAudience, setUncontrolledAudience] = useState(false);

  const audienceOpen = controlledAudience ?? uncontrolledAudience;
  const setAudienceOpen = (next: boolean) => {
    if (controlledAudience === undefined) {
      setUncontrolledAudience(next);
    }
    onAudienceModeChange?.(next);
  };

  const current = terms.data
    ? currentTerm(terms.data.items, selectedTermId)
    : null;
  const termId = current?.id ?? null;

  const courses = useQuery({
    queryKey: ["courses", termId],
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
  const courseItems = (courses.data?.items ?? []).filter(
    (course) => course.takesApplications,
  );
  const statusMap = courseStatusesById(statuses.data?.items ?? []);

  const remainingCourses = courseItems.filter((course) => {
    const stage = statusMap.get(course.id)?.selectionStage ?? "not_drawn";
    return !isCourseDone(stage);
  });
  const doneCourses = courseItems.filter((course) => {
    const stage = statusMap.get(course.id)?.selectionStage ?? "not_drawn";
    return isCourseDone(stage);
  });

  const activeTab: LotteryListTab =
    tab ?? (remainingCourses.length > 0 ? "remaining" : "done");
  const visibleCourses =
    activeTab === "remaining" ? remainingCourses : doneCourses;
  const selectedCourse =
    (selectedCourseId !== null
      ? courseItems.find((course) => course.id === selectedCourseId)
      : undefined) ??
    visibleCourses[0] ??
    null;
  const selectedIndex = selectedCourse
    ? visibleCourses.findIndex((course) => course.id === selectedCourse.id)
    : -1;
  const { prevCourse, nextCourse } = adjacentCourses(
    courseItems,
    visibleCourses,
    selectedCourse,
  );

  const remainingOptions = remainingCourses.map((course) => ({
    course,
    badgeLabel: lotteryCourseBadge(
      statusMap.get(course.id),
      course.capacity,
      shufflingCourseId === course.id,
    ).label,
  }));
  const doneOptions = doneCourses.map((course) => ({
    course,
    badgeLabel: lotteryCourseBadge(
      statusMap.get(course.id),
      course.capacity,
      false,
    ).label,
  }));

  const canOpenAudience = isHost && canRunLottery && selectedCourse !== null;
  const isShuffling = shufflingCourseId !== null;
  const summaryText =
    courses.data && statuses.data
      ? remainingCourses.length > 0
        ? `추첨 진행 중 · 남음 ${remainingCourses.length}개`
        : doneCourses.length > 0
          ? `모든 강좌 선발 마감 (${doneCourses.length}개)`
          : "등록된 강좌 없음"
      : undefined;

  return (
    <div className={styles.page}>
      {controlledAudience === undefined && canOpenAudience && (
        <div className={styles.audienceActionRow}>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={isShuffling}
            onClick={() => setAudienceOpen(true)}
          >
            참관 모드로 크게 보기
          </Button>
        </div>
      )}

      <TermBar
        terms={terms.data.items}
        current={current}
        onSelect={(id) => {
          setSelectedTermId(id);
          setTab(null);
          setSelectedCourseId(null);
          setShufflingCourseId(null);
        }}
        notice={null}
        onNotice={() => undefined}
        canEdit={false}
        showActions={false}
        compactMeta
        summary={summaryText}
      />

      {!isHost && (
        <NoticeBanner message="접속 PC에서는 추첨 결과를 실시간으로 조회할 수 있습니다. 추첨과 선발 마감은 호스트 PC에서 실행합니다." />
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
        courseItems.length === 0 ? (
          <NoticeBanner message="이 학기에 등록된 강좌가 없습니다. 강좌 탭에서 먼저 등록해 주세요." />
        ) : (
          <div className={styles.workspace}>
            <Card padding="none" className={styles.listCard}>
              <div
                className={styles.tabGroup}
                role="tablist"
                aria-label="추첨 진행 구분"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "remaining"}
                  disabled={isShuffling}
                  className={[
                    styles.tabButton,
                    activeTab === "remaining" ? styles.tabActive : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    setTab("remaining");
                    setSelectedCourseId(null);
                  }}
                >
                  마감 전 ({remainingCourses.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "done"}
                  disabled={isShuffling}
                  className={[
                    styles.tabButton,
                    activeTab === "done" ? styles.tabActive : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    setTab("done");
                    setSelectedCourseId(null);
                  }}
                >
                  선발 마감 ({doneCourses.length})
                </button>
              </div>

              {visibleCourses.length === 0 ? (
                <p className={styles.listEmpty}>
                  {activeTab === "remaining"
                    ? "마감 전 강좌가 없습니다."
                    : "선발 마감한 강좌가 없습니다."}
                </p>
              ) : (
                <ul
                  className={styles.courseList}
                  aria-label={
                    activeTab === "remaining"
                      ? "마감 전 강좌 목록"
                      : "선발 마감 강좌 목록"
                  }
                >
                  {visibleCourses.map((course) => {
                    const status = statusMap.get(course.id);
                    const count = status?.applicationCount ?? 0;
                    const guaranteed = status?.guaranteedCount ?? 0;
                    const selected = selectedCourse?.id === course.id;
                    const badge = lotteryCourseBadge(
                      status,
                      course.capacity,
                      shufflingCourseId === course.id,
                    );
                    return (
                      <li key={course.id}>
                        <button
                          type="button"
                          disabled={isShuffling && !selected}
                          aria-current={selected ? "true" : undefined}
                          className={[
                            styles.courseItem,
                            selected ? styles.courseItemSelected : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={() => setSelectedCourseId(course.id)}
                        >
                          <div className={styles.courseItemTop}>
                            <span
                              className={[
                                styles.courseItemName,
                                selected ? styles.courseItemNameSelected : "",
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
                          <span className={styles.courseItemMeta}>
                            {course.capacity !== null
                              ? `${count} / ${course.capacity}명 · 우선 ${guaranteed}`
                              : `우선 ${guaranteed}`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <div className={styles.boardSide}>
              {selectedCourse ? (
                <LotteryBoard
                  termId={current.id}
                  course={selectedCourse}
                  position={selectedIndex + 1}
                  totalInTab={visibleCourses.length}
                  nextCourse={nextCourse}
                  onSelectCourse={(id) => setSelectedCourseId(id)}
                  onShufflingChange={(active) =>
                    setShufflingCourseId(active ? selectedCourse.id : null)
                  }
                  onClosed={() => {
                    setShufflingCourseId(null);
                    setTab(activeTab);
                    setSelectedCourseId(selectedCourse.id);
                  }}
                />
              ) : (
                <Card>
                  <NoticeBanner message="왼쪽에서 강좌를 고르면 신청자, 당첨자, 대기자가 나옵니다." />
                </Card>
              )}
            </div>
          </div>
        )
      ) : (
        <NoticeBanner message="강좌를 불러오는 중입니다…" />
      )}

      {audienceOpen && isHost && canRunLottery && selectedCourse && (
        <AudienceLotteryView
          termId={current.id}
          termName={current.name}
          course={selectedCourse}
          remainingCourses={remainingOptions}
          doneCourses={doneOptions}
          prevCourse={prevCourse}
          nextCourse={nextCourse}
          remainingCount={remainingCourses.length}
          onSelectCourse={(id) => {
            if (remainingCourses.some((candidate) => candidate.id === id)) {
              setTab("remaining");
            }
            setSelectedCourseId(id);
          }}
          onExit={() => setAudienceOpen(false)}
          onClosed={() => {
            setTab(activeTab);
            setSelectedCourseId(selectedCourse.id);
          }}
        />
      )}
    </div>
  );
}
