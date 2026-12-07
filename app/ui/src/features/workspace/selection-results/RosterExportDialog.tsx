import { useId, useRef, useState } from "react";
import type { MaskCharCode } from "../../../api/generated/MaskCharCode";
import type { RosterColumnCode } from "../../../api/generated/RosterColumnCode";
import type { RosterKindCode } from "../../../api/generated/RosterKindCode";
import { saveFile } from "../../../api/saveFile";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import {
  COLUMN_LABELS,
  KIND_RULES,
  MASK_CHAR_LABELS,
  MASK_CHARS,
  ROSTER_KINDS,
  ROSTER_KIND_CARD_TITLES,
  ROSTER_KIND_LABELS,
  exportRequest,
  isIncluded,
  rememberChoices,
  rememberedChoices,
  rememberedKind,
  rosterFileName,
  toggle,
  type RosterChoices,
} from "./rosterChoices";
import { exportRoster } from "./rostersApi";
import styles from "./RosterExportDialog.module.css";

/** 명단 종류 카드 설명(BR-P2~P4, BR-P12~P13). */
const KIND_HINTS: Record<RosterKindCode, string> = {
  raw: "강좌별 시트 · 당첨자·대기자 나란히",
  posted_by_course: "강좌별 시트 · 기관 게시판용 명단",
  posted_by_member: "회원 가나다순 1줄 요약 명단",
  attendance: "강좌별 시트 · 당첨자 가나다순 출석부",
};

/** {@link RosterExportDialog}의 속성. */
export interface RosterExportDialogProps {
  termId: number;
  /** 파일 이름과 안내에 쓴다. 예: 2027년 1학기 */
  termName: string;
  /** 원본 명단을 내보낼 수 있는 역할인지(BR-P10). 아니면 원본을 보여 주지 않는다. */
  canExportRaw: boolean;
  /** 출석부를 내보낼 수 있는 역할인지(BR-P10). 아니면 출석부를 보여 주지 않는다. */
  canExportAttendance: boolean;
  /** 확정 받기를 켠 학기인지. 출석부 안내 문구에 쓴다(BR-P12). */
  confirmationRequired: boolean;
  /** 저장했다. 저장한 파일 경로. */
  onSaved: (path: string) => void;
  onCancel: () => void;
}

/**
 * 명단·출석부 내보내기 모달 대화상자(BR-P1~P13).
 *
 * 2×2 카드로 문서 종류를 고르고, 개인정보 포함 및 가림 설정 상자에서 추가 칸·가릴 칸·가림 글자를
 * 고른다. 내보내면 호스트에서 Excel 파일을 받아 이 PC의 저장 창을 띄운다(ADR 0018).
 */
export function RosterExportDialog({
  termId,
  termName,
  canExportRaw,
  canExportAttendance,
  confirmationRequired,
  onSaved,
  onCancel,
}: RosterExportDialogProps) {
  const kinds = ROSTER_KINDS.filter(
    (candidate) =>
      (canExportRaw || candidate !== "raw") &&
      (canExportAttendance || candidate !== "attendance"),
  );
  const [kind, setKind] = useState(() => rememberedKind(localStorage, kinds));
  const [choices, setChoices] = useState<RosterChoices>(() =>
    rememberedChoices(localStorage, kind),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exportButtonRef = useRef<HTMLButtonElement>(null);

  const kindGroupId = useId();
  const includeGroupId = useId();
  const maskGroupId = useId();
  const maskCharId = useId();

  const rule = KIND_RULES[kind];
  const maskSymbol = MASK_CHAR_LABELS[choices.maskChar];

  const chooseKind = (next: RosterKindCode) => {
    setKind(next);
    setChoices(rememberedChoices(localStorage, next));
    setError(null);
  };
  const setIncluded = (column: RosterColumnCode, on: boolean) =>
    setChoices({
      ...choices,
      include: toggle(choices.include, column, on, rule.optional),
    });
  const setMasked = (column: RosterColumnCode, on: boolean) =>
    setChoices({
      ...choices,
      mask: toggle(choices.mask, column, on, rule.maskable),
    });

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const contents = await exportRoster(termId, exportRequest(kind, choices));
      rememberChoices(localStorage, kind, choices);
      const path = await saveFile(rosterFileName(termName, kind), contents);
      if (path === null) {
        // 저장 창을 닫음. 이 창은 그대로 두어 다시 고를 수 있게
        setBusy(false);
        return;
      }
      onSaved(path);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "명단을 내보내지 못했습니다",
      );
      setBusy(false);
    }
  };

  const description =
    kind === "attendance"
      ? confirmationRequired
        ? `${termName}에서 선발을 마감한 강좌의 확정한 당첨자만 들어갑니다. 아직 확정하지 않은 당첨자, 대기자, 포기한 신청은 넣지 않고, 자리 보장 색칠도 하지 않습니다.`
        : `${termName}에서 선발을 마감한 강좌의 당첨자만 들어갑니다. 대기자와 포기한 신청은 넣지 않고, 자리 보장 색칠도 하지 않습니다.`
      : `${termName}에서 선발을 마감한 강좌가 들어갑니다. 포기한 신청은 넣지 않고, 자리 보장 당첨은 색칠합니다.`;

  return (
    <ModalDialog
      open
      size="lg"
      title="명단·출석부 내보내기"
      subtitle={`${termName} 기준 · 개인정보가 담긴 파일은 사용 후 안전하게 관리하세요.`}
      busy={busy}
      initialFocusRef={exportButtonRef}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            취소
          </Button>
          <Button
            ref={exportButtonRef}
            variant="primary"
            busy={busy}
            busyLabel="만드는 중…"
            onClick={() => void submit()}
          >
            {ROSTER_KIND_LABELS[kind]} 내보내기 (.xlsx)
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <section className={styles.section}>
          <h2 id={kindGroupId} className={styles.sectionTitle}>
            1. 내보낼 문서 종류
          </h2>
          <div
            role="radiogroup"
            aria-labelledby={kindGroupId}
            className={styles.kindGrid}
          >
            {kinds.map((candidate) => {
              const selected = kind === candidate;
              return (
                <label
                  key={candidate}
                  className={[
                    styles.kindCard,
                    selected ? styles.kindCardSelected : "",
                    busy ? styles.kindCardDisabled : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <input
                    type="radio"
                    name="roster-kind"
                    className={styles.srOnlyRadio}
                    checked={selected}
                    disabled={busy}
                    onChange={() => chooseKind(candidate)}
                  />
                  <span
                    className={[
                      styles.radioDot,
                      selected ? styles.radioDotSelected : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-hidden="true"
                  />
                  <span className={styles.kindCardText}>
                    <span
                      className={[
                        styles.kindCardTitle,
                        selected ? styles.kindCardTitleSelected : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {ROSTER_KIND_CARD_TITLES[candidate]}
                    </span>
                    <span className={styles.kindCardHint}>
                      {KIND_HINTS[candidate]}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <p className={styles.kindDescription}>{description}</p>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>2. 개인정보 포함 및 가림 설정</h2>
          <div className={styles.privacyBox}>
            <div
              role="group"
              aria-labelledby={includeGroupId}
              className={styles.optionRow}
            >
              <span id={includeGroupId} className={styles.rowLabel}>
                추가 칸
              </span>
              <div className={styles.checkboxGroup}>
                {rule.optional.map((column) => (
                  <Checkbox
                    key={column}
                    label={
                      rule.alwaysMasked.includes(column)
                        ? `${COLUMN_LABELS[column]} (늘 가림)`
                        : COLUMN_LABELS[column]
                    }
                    checked={choices.include.includes(column)}
                    disabled={busy}
                    onChange={(event) =>
                      setIncluded(column, event.target.checked)
                    }
                  />
                ))}
              </div>
            </div>

            <div className={styles.maskRow}>
              <div
                role="group"
                aria-labelledby={maskGroupId}
                className={styles.maskLeft}
              >
                <span id={maskGroupId} className={styles.rowLabel}>
                  가릴 칸
                </span>
                <div className={styles.checkboxGroup}>
                  {rule.maskable.map((column) => (
                    <Checkbox
                      key={column}
                      label={
                        column === "name"
                          ? `이름 가림 (홍${maskSymbol}동)`
                          : COLUMN_LABELS[column]
                      }
                      checked={choices.mask.includes(column)}
                      disabled={busy || !isIncluded(kind, choices, column)}
                      onChange={(event) =>
                        setMasked(column, event.target.checked)
                      }
                    />
                  ))}
                </div>
              </div>

              <div className={styles.maskCharBox}>
                <label htmlFor={maskCharId} className={styles.rowLabel}>
                  가림 글자
                </label>
                <select
                  id={maskCharId}
                  className={styles.maskCharSelect}
                  value={choices.maskChar}
                  disabled={busy}
                  onChange={(event) =>
                    setChoices({
                      ...choices,
                      maskChar: event.target.value as MaskCharCode,
                    })
                  }
                >
                  {MASK_CHARS.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {MASK_CHAR_LABELS[candidate]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </section>

        {error && <NoticeBanner tone="error" message={error} />}
      </div>
    </ModalDialog>
  );
}
