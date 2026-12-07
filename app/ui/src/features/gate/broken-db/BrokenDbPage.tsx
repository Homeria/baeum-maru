import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { pickBackupFile } from "../../../api/appCommands";
import { APP_VERSION } from "../../../api/client";
import type { RestorePreviewResponse } from "../../../api/generated/RestorePreviewResponse";
import type { StartupStateResponse } from "../../../api/generated/StartupStateResponse";
import { SplitAuthLayout } from "../../../components/shell/SplitAuthLayout";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { formatHostDateTime } from "../../../lib/dates";
import {
  type RestoreSource,
  BACKUP_KIND_LABELS,
  previewLines,
} from "../../workspace/backups";
import authStyles from "../../../components/shell/gateForm.module.css";
import { previewBrokenDbBackup, restoreBrokenDb } from "./api";

/** {@link BrokenDbPage}의 속성. */
export interface BrokenDbPageProps {
  /** `state`가 `broken`인 응답. */
  startup: StartupStateResponse;
}

/** 되돌릴 백업과 그 미리보기. */
interface Chosen {
  source: RestoreSource;
  preview: RestorePreviewResponse;
  /** 앱이 권한 가장 최근 정상 백업인지. */
  suggested: boolean;
}

/**
 * DB가 깨졌을 때 로그인 없이 복원하는 화면(ADR 0011). 이 PC의 창에서만 뜬다.
 *
 * 가장 최근 정상 백업을 권하고, 다른 백업이나 다른 곳의 파일도 고를 수 있다. 데이터는 보여 주지
 * 않고 개수와 학기 이름만 보여 준다. 되돌리면 앱이 다시 켜지고 평소처럼 로그인한다.
 */
export function BrokenDbPage({ startup }: BrokenDbPageProps) {
  const [chosen, setChosen] = useState<Chosen | null>(
    startup.suggestion === null
      ? null
      : {
          source: { fileName: startup.suggestion.fileName },
          preview: startup.suggestion.preview,
          suggested: true,
        },
  );

  const choose = useMutation({
    mutationFn: async (source: RestoreSource | "pick") => {
      if (source !== "pick") {
        return {
          source,
          preview: await previewBrokenDbBackup(source),
          suggested: false,
        };
      }
      const path = await pickBackupFile();
      if (path === null) {
        return null;
      }
      const picked: RestoreSource = { path };
      return {
        source: picked,
        preview: await previewBrokenDbBackup(picked),
        suggested: false,
      };
    },
    onSuccess: (found) => {
      if (found !== null) {
        setChosen(found);
      }
    },
  });

  const restore = useMutation({
    mutationFn: (source: RestoreSource) => restoreBrokenDb(source),
  });

  const busy = choose.isPending || restore.isPending;
  const failure = restore.error ?? choose.error;

  return (
    <SplitAuthLayout
      panelTitle="긴급 백업 복원"
      panelDescription="로그인 없이 기존 백업 파일로 데이터를 되돌립니다."
      panelFooter={`호스트 PC · ${APP_VERSION}`}
      cardTitle="데이터 파일을 열 수 없습니다"
      cardSubtitle="복원할 백업을 고르면 현재 손상 파일은 따로 보관한 뒤 되돌립니다."
      cardTone="danger"
      cardWidth="lg"
    >
      <div className={authStyles.stack}>
        <NoticeBanner message="직원 계정과 PIN도 백업 때로 돌아갑니다. 되돌린 뒤 직원 목록을 확인해 주세요." />

        {chosen === null ? (
          <NoticeBanner
            tone="error"
            message="쓸 수 있는 백업을 찾지 못했습니다. 외장 드라이브 등 다른 곳의 백업 파일을 골라 주세요."
          />
        ) : (
          <Card
            headingLevel={3}
            title={
              chosen.suggested ? "가장 최근 정상 백업" : "선택한 백업 미리보기"
            }
          >
            <div className={authStyles.stack}>
              <ul className={authStyles.steps}>
                {previewLines(chosen.preview).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <div className={authStyles.actions}>
                <Button
                  variant="primary"
                  disabled={busy}
                  busy={restore.isPending}
                  busyLabel="복원하는 중…"
                  onClick={() => restore.mutate(chosen.source)}
                >
                  이 백업으로 복원
                </Button>
              </div>
            </div>
          </Card>
        )}

        {failure !== null && (
          <NoticeBanner tone="error" message={failure.message} />
        )}

        {startup.backups.length > 0 && (
          <ul className={authStyles.backupRows} aria-label="저장된 백업 목록">
            {startup.backups.map((backup, index) => {
              const isSelected =
                chosen !== null &&
                "fileName" in chosen.source &&
                chosen.source.fileName === backup.fileName;
              return (
                <li
                  key={backup.fileName}
                  className={[
                    authStyles.backupRow,
                    index === 0 ? authStyles.backupRowLatest : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span
                    className={
                      index === 0
                        ? authStyles.backupLabelBold
                        : authStyles.backupLabel
                    }
                  >
                    {formatHostDateTime(backup.takenAt)} ·{" "}
                    {BACKUP_KIND_LABELS[backup.kind]}
                  </span>
                  <Button
                    size="sm"
                    variant={isSelected ? "primary" : "secondary"}
                    disabled={busy}
                    onClick={() => {
                      if (isSelected && chosen !== null) {
                        restore.mutate(chosen.source);
                      } else {
                        choose.mutate({ fileName: backup.fileName });
                      }
                    }}
                  >
                    {isSelected ? "이 백업으로 복원" : "이 백업 고르기"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <div className={authStyles.fullActions}>
          <Button
            variant="secondary"
            disabled={busy}
            busy={choose.isPending}
            busyLabel="확인하는 중…"
            onClick={() => choose.mutate("pick")}
          >
            외장 드라이브 등 다른 곳의 백업 파일 고르기
          </Button>
        </div>
      </div>
    </SplitAuthLayout>
  );
}
