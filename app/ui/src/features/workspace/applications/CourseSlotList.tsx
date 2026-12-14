import { useState, type ReactNode } from "react";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { ApplicationResponse } from "../../../api/generated/ApplicationResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import type { SelectionStageCode } from "../../../api/generated/SelectionStageCode";
import { Card } from "../../../components/surface/Card";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { courseName, scheduleSummary } from "../courses";
import {
  RULE_LABELS,
  additionalLabel,
  type ChosenPriorities,
} from "./applicationsData";
import { courseRuleHints, type TermApplicationRules } from "./courseRuleHints";
import { computeSlotCount, slotCandidates } from "./courseSlotData";
import { PrioritySelector } from "./PrioritySelector";
import styles from "./CourseSlotList.module.css";

/** {@link CourseSlotList}의 속성. */
export interface CourseSlotListProps {
  /** 이 학기의 전체 강좌 목록. */
  courses: readonly CourseResponse[];
  /** 강좌 id별 현재 신청 인원. */
  counts: ReadonlyMap<number, number>;
  /** 강좌 id별 선발 단계. */
  stages: ReadonlyMap<number, SelectionStageCode>;
  /** 마감 강좌의 추가 신청 미리 보기. */
  additional: ReadonlyMap<number, AdditionalOutcomeResponse>;
  /** 학기 종료일이 지났는지 여부. */
  termEnded: boolean;
  /** 강의실 이름에 건물을 붙일지. */
  showBuilding: boolean;
  /** 학기의 신청 규칙(BR-A1~A3). */
  rules: TermApplicationRules;
  /** 기관에 등록된 우선 배정 사유 목록. */
  reasons: readonly PriorityReasonResponse[];
  /** 우선 배정 사유를 붙일 수 있는 권한인지. */
  canAssign: boolean;
  /** 신청 규칙 예외를 줄 수 있는 권한인지. */
  canOverride: boolean;
  /** 강좌를 고르고 신청할 수 있는 상태인지. */
  selectable: boolean;
  /** 고른 회원이 이미 신청한 강좌 목록(신청 탭 전용). */
  appliedItems?: readonly ApplicationResponse[];
  /** 새로 고른 강좌 id 목록(고른 순서). */
  chosen: readonly number[];
  /** 새로 고른 강좌별 우선 배정 사유. */
  priorities: ChosenPriorities;
  /** `slotIndex`번째 새 선택 칸에서 강좌를 골랐을 때. */
  onPickSlot: (slotIndex: number, courseId: number) => void;
  /** `slotIndex`번째 새 선택 칸을 비울 때. */
  onClearSlot: (slotIndex: number) => void;
  /** 새로 고른 강좌의 우선 배정 사유를 토글할 때. */
  onTogglePriority: (courseId: number, reasonId: number) => void;
  /** 이미 신청된 강좌의 삭제를 요청할 때(신청 탭 전용). */
  onRequestDeleteApplied?: (application: ApplicationResponse) => void;
  /** 이미 신청된 강좌의 우선 배정 사유를 바꿀 때(신청 탭 전용). */
  onToggleAppliedPriority?: (
    application: ApplicationResponse,
    reasonId: number,
  ) => void;
  /** 기존 신청 변경 중 여부. */
  appliedBusy?: boolean;
  /** 머리말 제목 옆 상태 배지(예: `김영희 · 2 / 최대 4개`). */
  headerBadge?: string;
  /** 회원을 아직 고르지 않았을 때 등 본문 대신 보여 줄 안내. */
  emptyStateMessage?: string;
  /** 조회 전용이고 신청 내역이 없을 때 안내. */
  readOnlyEmptyMessage?: string;
  /** 슬롯 목록 아래에 둘 안내 문구(신규 접수 탭 전용). */
  guidanceText?: string;
  /** 완료·오류 배너 영역. */
  banner?: ReactNode;
  /** 바닥 왼쪽 요약 영역. */
  footerLeft?: ReactNode;
  /** 바닥 오른쪽 버튼 영역. */
  footerRight?: ReactNode;
}

function capacityMeta(
  count: number,
  capacity: number | null,
): string | undefined {
  if (capacity === null) {
    return undefined;
  }
  return count >= capacity
    ? `${count} / ${capacity}명 (추첨 예정)`
    : `${count} / ${capacity}명`;
}

/**
 * 신청 탭과 신규 접수 탭이 함께 쓰는 `2. 신청 강좌 고르기` 단계형 슬롯 카드.
 *
 * 앞 칸에서 고른 강좌와 시간이 겹치거나 같은 과목인 강좌는 다음 칸 후보에서 자동으로 빼고,
 * 필요할 때만 '규칙에 걸린 강좌도 보기'를 켜서 확인·예외 선택할 수 있게 한다.
 */
export function CourseSlotList({
  courses,
  counts,
  stages,
  additional,
  termEnded,
  showBuilding,
  rules,
  reasons,
  canAssign,
  canOverride,
  selectable,
  appliedItems = [],
  chosen,
  priorities,
  onPickSlot,
  onClearSlot,
  onTogglePriority,
  onRequestDeleteApplied,
  onToggleAppliedPriority,
  appliedBusy = false,
  headerBadge,
  emptyStateMessage,
  readOnlyEmptyMessage,
  guidanceText,
  banner,
  footerLeft,
  footerRight,
}: CourseSlotListProps) {
  const [showRuleViolations, setShowRuleViolations] = useState(false);
  const [openSlotIndex, setOpenSlotIndex] = useState<number | null>(null);

  const courseById = new Map(courses.map((course) => [course.id, course]));
  const appliedIds = new Set(appliedItems.map((item) => item.courseId));
  const appliedCount = appliedItems.length;

  const totalSlots = computeSlotCount({
    appliedCount,
    chosenCount: chosen.length,
    maxApplications: rules.maxApplications,
    selectable,
    showRuleViolations,
    canOverride,
  });

  const chosenHints = selectable
    ? courseRuleHints(courses, appliedIds, chosen, rules)
    : new Map<number, readonly string[]>();

  const reasonNames = (ids: readonly number[]) =>
    reasons
      .filter((reason) => ids.includes(reason.id))
      .map((reason) => reason.name)
      .join(", ");

  const renderCandidatePanel = (
    slotIndex: number,
    currentCourseId?: number,
  ) => {
    const prefixChosen = chosen.slice(0, slotIndex);
    const { candidates, hiddenByRulesCount } = slotCandidates({
      courses,
      counts,
      appliedIds,
      prefixChosen,
      stages,
      additional,
      termEnded,
      rules,
      showRuleViolations,
    });

    return (
      <div
        className={styles.candidateBox}
        role="region"
        aria-label={`${appliedCount + slotIndex + 1}번째 강좌 후보`}
      >
        {candidates.length === 0 ? (
          <p className={styles.candidateEmpty}>
            선택할 수 있는 강좌가 없습니다.
          </p>
        ) : (
          <ul className={styles.candidateList}>
            {candidates.map((item) => {
              const summary = scheduleSummary(
                item.course.schedules,
                showBuilding,
              );
              const blockedByRule = Boolean(item.ruleHints && !canOverride);
              const isCurrent = currentCourseId === item.course.id;
              return (
                <li key={item.course.id}>
                  <button
                    type="button"
                    disabled={blockedByRule}
                    className={[
                      styles.candidateRow,
                      isCurrent ? styles.candidateRowCurrent : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => {
                      onPickSlot(slotIndex, item.course.id);
                      setOpenSlotIndex(null);
                    }}
                  >
                    <span className={styles.candidateMain}>
                      <span className={styles.candidateTitleLine}>
                        <span className={styles.candidateName}>
                          {courseName(item.course)}
                        </span>
                        {summary.times && (
                          <span className={styles.candidateTime}>
                            {" · "}
                            {summary.times}
                          </span>
                        )}
                      </span>
                      {item.ruleHints && (
                        <span className={styles.candidateRuleLine}>
                          <StatusPill tone="bad">
                            {blockedByRule ? "선택 불가" : "예외 필요"}
                          </StatusPill>
                          <span className={styles.candidateRuleText}>
                            {item.ruleHints.join(" · ")}
                          </span>
                        </span>
                      )}
                    </span>

                    <span className={styles.candidateRight}>
                      {item.preview ? (
                        <StatusPill
                          tone={
                            item.preview.kind === "selected" ? "ok" : "neutral"
                          }
                        >
                          추가 신청: {additionalLabel(item.preview)}
                        </StatusPill>
                      ) : item.course.capacity !== null ? (
                        <span
                          className={[
                            styles.candidateRatio,
                            item.willDraw
                              ? styles.ratioDraw
                              : styles.ratioWithin,
                          ].join(" ")}
                        >
                          {item.count} / {item.course.capacity}명
                          {item.willDraw ? " (추첨)" : ""}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {hiddenByRulesCount > 0 && (
          <p className={styles.hiddenHint}>
            앞 칸 강좌와 시간이 겹치거나 같은 과목인 {hiddenByRulesCount}개
            강좌는 빠졌습니다.
          </p>
        )}
      </div>
    );
  };

  // 다음 활성 빈 슬롯(chosen.length)의 후보 정보
  const nextSlotIndex = chosen.length;
  const nextSlotNumber = appliedCount + nextSlotIndex + 1;
  const hasNextEmptySlot =
    selectable && appliedCount + nextSlotIndex < totalSlots;
  const nextSlotInfo = hasNextEmptySlot
    ? slotCandidates({
        courses,
        counts,
        appliedIds,
        prefixChosen: chosen,
        stages,
        additional,
        termEnded,
        rules,
        showRuleViolations,
      })
    : null;

  const lockedSlotNumbers: number[] = [];
  if (hasNextEmptySlot) {
    for (
      let slot = appliedCount + nextSlotIndex + 2;
      slot <= totalSlots;
      slot += 1
    ) {
      lockedSlotNumbers.push(slot);
    }
  }

  return (
    <Card padding="none" className={styles.card}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <h2 className={styles.title}>2. 신청 강좌 고르기</h2>
          {headerBadge && <StatusPill tone="primary">{headerBadge}</StatusPill>}
        </div>

        {selectable && (
          <label className={styles.ruleToggle}>
            <input
              type="checkbox"
              checked={showRuleViolations}
              onChange={(event) => setShowRuleViolations(event.target.checked)}
            />
            <span>규칙에 걸린 강좌도 보기</span>
          </label>
        )}
      </div>

      <div className={styles.body}>
        {banner}

        {emptyStateMessage ? (
          <div className={styles.emptyBox}>{emptyStateMessage}</div>
        ) : courses.length === 0 ? (
          <div className={styles.emptyBox}>
            이 학기에 등록된 강좌가 없습니다. 강좌 탭에서 먼저 등록해 주세요.
          </div>
        ) : !selectable && appliedCount === 0 ? (
          <div className={styles.emptyBox}>
            {readOnlyEmptyMessage ?? "이 학기에 낸 신청이 없습니다."}
          </div>
        ) : (
          <div className={styles.slotList}>
            {/* 1. 이미 신청된 강좌 슬롯 */}
            {appliedItems.map((application, index) => {
              const course = courseById.get(application.courseId);
              const name = course ? courseName(course) : "지워진 강좌";
              const summary = course
                ? scheduleSummary(course.schedules, showBuilding)
                : null;
              const count = counts.get(application.courseId) ?? 0;
              const stage = stages.get(application.courseId) ?? "not_drawn";
              const metaParts = [
                summary?.times,
                summary?.room,
                course?.instructorName ?? undefined,
                course ? capacityMeta(count, course.capacity) : undefined,
              ].filter(Boolean);

              return (
                <div key={application.id} className={styles.slotApplied}>
                  <div className={styles.slotTop}>
                    <div className={styles.slotTitleGroup}>
                      <span className={styles.badgeApplied}>{index + 1}</span>
                      <span className={styles.slotCourseName}>{name}</span>
                      <StatusPill tone="ok">이미 신청됨</StatusPill>
                      {application.overriddenRules.length > 0 && (
                        <StatusPill tone="neutral">
                          예외:{" "}
                          {application.overriddenRules
                            .map((rule) => RULE_LABELS[rule])
                            .join(", ")}
                        </StatusPill>
                      )}
                    </div>
                    {onRequestDeleteApplied && (
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={appliedBusy}
                        onClick={() => onRequestDeleteApplied(application)}
                      >
                        신청 삭제
                      </Button>
                    )}
                  </div>

                  <div className={styles.slotBottom}>
                    <span className={styles.slotMeta}>
                      {metaParts.join(" · ")}
                    </span>
                    {canAssign &&
                    reasons.length > 0 &&
                    onToggleAppliedPriority ? (
                      <PrioritySelector
                        reasons={reasons}
                        checked={application.priorityReasonIds}
                        courseName={name}
                        disabled={appliedBusy || stage === "closed"}
                        onToggle={(reasonId) =>
                          onToggleAppliedPriority(application, reasonId)
                        }
                      />
                    ) : (
                      application.priorityReasonIds.length > 0 && (
                        <StatusPill tone="turn">
                          우선 배정:{" "}
                          {reasonNames(application.priorityReasonIds)}
                        </StatusPill>
                      )
                    )}
                  </div>
                </div>
              );
            })}

            {/* 2. 새로 고른 강좌 슬롯 */}
            {selectable &&
              chosen.map((courseId, slotIndex) => {
                const course = courseById.get(courseId);
                const name = course ? courseName(course) : "지워진 강좌";
                const summary = course
                  ? scheduleSummary(course.schedules, showBuilding)
                  : null;
                const count = counts.get(courseId) ?? 0;
                const preview = !termEnded
                  ? additional.get(courseId)
                  : undefined;
                const isAdditional = preview !== undefined;
                const slotNumber = appliedCount + slotIndex + 1;
                const isOpen = openSlotIndex === slotIndex;
                const ruleHints = chosenHints.get(courseId);
                const metaParts = [
                  summary?.room,
                  course?.instructorName ?? undefined,
                  course ? capacityMeta(count, course.capacity) : undefined,
                ].filter(Boolean);

                return (
                  <div
                    key={`${slotIndex}-${courseId}`}
                    className={styles.slotActive}
                  >
                    <div className={styles.slotTop}>
                      <span className={styles.badgeActive}>{slotNumber}</span>
                      <button
                        type="button"
                        className={[
                          styles.slotTrigger,
                          isOpen ? styles.slotTriggerOpen : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        aria-expanded={isOpen}
                        onClick={() =>
                          setOpenSlotIndex(isOpen ? null : slotIndex)
                        }
                      >
                        <span className={styles.slotTriggerLabel}>
                          {name}
                          {summary?.times ? ` · ${summary.times}` : ""}
                        </span>
                        <span className={styles.caret} aria-hidden="true">
                          {isOpen ? "▴" : "▾"}
                        </span>
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onClearSlot(slotIndex);
                          setOpenSlotIndex(null);
                        }}
                      >
                        비우기
                      </Button>
                    </div>

                    <div className={styles.slotBottom}>
                      <div className={styles.slotMetaGroup}>
                        <span className={styles.slotMeta}>
                          {metaParts.join(" · ")}
                        </span>
                        {preview && (
                          <StatusPill
                            tone={
                              preview.kind === "selected" ? "ok" : "neutral"
                            }
                          >
                            추가 신청: {additionalLabel(preview)}
                          </StatusPill>
                        )}
                        {ruleHints && (
                          <StatusPill tone="bad">예외 필요</StatusPill>
                        )}
                      </div>

                      {canAssign && reasons.length > 0 && !isAdditional && (
                        <PrioritySelector
                          reasons={reasons}
                          checked={priorities.get(courseId) ?? []}
                          courseName={name}
                          onToggle={(reasonId) =>
                            onTogglePriority(courseId, reasonId)
                          }
                        />
                      )}
                    </div>

                    {isOpen && renderCandidatePanel(slotIndex, courseId)}
                  </div>
                );
              })}

            {/* 3. 다음 활성 빈 슬롯 */}
            {hasNextEmptySlot && nextSlotInfo && (
              <div className={styles.slotActive}>
                <div className={styles.slotTop}>
                  <span className={styles.badgeActive}>{nextSlotNumber}</span>
                  <button
                    type="button"
                    className={[
                      styles.slotTrigger,
                      styles.slotTriggerEmpty,
                      openSlotIndex === nextSlotIndex
                        ? styles.slotTriggerOpen
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-expanded={openSlotIndex === nextSlotIndex}
                    onClick={() =>
                      setOpenSlotIndex(
                        openSlotIndex === nextSlotIndex ? null : nextSlotIndex,
                      )
                    }
                  >
                    <span className={styles.slotTriggerLabel}>
                      {nextSlotNumber}번째 강좌 고르기 (신청 가능{" "}
                      {nextSlotInfo.candidates.length}개)
                    </span>
                    <span className={styles.caret} aria-hidden="true">
                      {openSlotIndex === nextSlotIndex ? "▴" : "▾"}
                    </span>
                  </button>
                </div>

                {openSlotIndex === nextSlotIndex
                  ? renderCandidatePanel(nextSlotIndex)
                  : nextSlotInfo.hiddenByRulesCount > 0 && (
                      <p className={styles.inlineHiddenHint}>
                        앞 칸 강좌와 시간이 겹치거나 같은 과목인{" "}
                        {nextSlotInfo.hiddenByRulesCount}개 강좌는 빠졌습니다.
                      </p>
                    )}
              </div>
            )}

            {/* 4. 잠긴 다음 슬롯 */}
            {lockedSlotNumbers.map((slotNumber) => (
              <div key={slotNumber} className={styles.slotLocked}>
                <span className={styles.badgeLocked}>{slotNumber}</span>
                <span className={styles.lockedText}>
                  {slotNumber - 1}번째 강좌를 고르면 열립니다.
                </span>
              </div>
            ))}
          </div>
        )}

        {guidanceText && <p className={styles.guidanceBox}>{guidanceText}</p>}
      </div>

      {(footerLeft || footerRight) && (
        <div className={styles.footer}>
          <div className={styles.footerLeft}>{footerLeft}</div>
          {footerRight && (
            <div className={styles.footerRight}>{footerRight}</div>
          )}
        </div>
      )}
    </Card>
  );
}
