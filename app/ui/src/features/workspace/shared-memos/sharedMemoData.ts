import { HostError } from "../../../api/client";
import { formErrorsFrom } from "../../../api/formErrors";
import {
  failureModal,
  type NoticeModalItem,
  type ToastMessage,
} from "../../../lib/toastMessage";

/** 공용 메모 한 건의 최대 글자 수(BR-N1). */
export const SHARED_MEMO_MAX_LENGTH = 500;

/** 쓰는 칸 위에 늘 보여 주는 개인정보·보관 안내 문구. */
export const SHARED_MEMO_GUIDE = "회원 정보는 적지 마세요. 30일 뒤 지워집니다";

const SHARED_MEMO_PREVIEW_MAX_LENGTH = 60;
const SHARED_MEMO_PREVIEW_MAX_LINES = 2;

/**
 * 공용 메모의 글자 수를 서버와 같은 기준(앞뒤 공백 제거 후 코드 포인트 수)으로 센다.
 */
export function sharedMemoCharCount(text: string): number {
  return Array.from(text.trim()).length;
}

/**
 * 삭제 확인 창에서만 보여 줄 메모 본문 앞부분을 뽑는다.
 *
 * 줄바꿈은 최대 2줄까지만 남기고, 60글자를 넘거나 줄이 더 있으면 `…`을 붙인다.
 */
export function sharedMemoPreview(content: string): string {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  const lines = normalized.split("\n");
  const slicedLines = lines.slice(0, SHARED_MEMO_PREVIEW_MAX_LINES);
  const joined = slicedLines.join("\n");
  const points = Array.from(joined);
  const truncatedByLines = lines.length > SHARED_MEMO_PREVIEW_MAX_LINES;
  const truncatedByLength = points.length > SHARED_MEMO_PREVIEW_MAX_LENGTH;
  if (!truncatedByLines && !truncatedByLength) {
    return joined;
  }
  const body = truncatedByLength
    ? points.slice(0, SHARED_MEMO_PREVIEW_MAX_LENGTH).join("").trimEnd()
    : joined.trimEnd();
  return `${body}…`;
}

/** 호스트 오류에서 `content` 칸의 422 인라인 오류 문구를 꺼낸다. */
export function sharedMemoFormErrorFrom(error: unknown): string | null {
  return formErrorsFrom(error, ["content"]).fields.content ?? null;
}

/** 공용 메모 등록 완료 알약 문구. 본문은 넣지 않고 공개 참관 화면에도 띄우지 않는다. */
export function sharedMemoCreatedToast(): ToastMessage {
  return { title: "공용 메모 등록" };
}

/** 공용 메모 삭제 완료 알약 문구. 본문은 넣지 않고 공개 참관 화면에도 띄우지 않는다. */
export function sharedMemoDeletedToast(authorName: string): ToastMessage {
  return {
    title: "공용 메모 삭제",
    detail: authorName.trim(),
  };
}

/** 실패 모달과 목록 재조회 여부. */
export interface SharedMemoFailureNotice {
  modal: NoticeModalItem;
  shouldRefetch: boolean;
}

/**
 * 공용 메모 등록 실패(422 인라인 오류 외)의 알림 모달과 재조회 여부를 정한다.
 */
export function sharedMemoCreateFailedModal(
  error: unknown,
): SharedMemoFailureNotice {
  const reason =
    error instanceof Error ? error.message : "공용 메모를 등록하지 못했습니다";
  const rejectedByServer =
    error instanceof HostError && error.status >= 400 && error.status < 500;
  return {
    modal: failureModal("공용 메모 등록 실패", reason, {
      note: rejectedByServer
        ? "메모는 저장되지 않았습니다."
        : "저장됐는지 확인하지 못했습니다. 목록을 확인한 뒤 다시 해 주세요.",
    }),
    shouldRefetch: !rejectedByServer,
  };
}

/**
 * 공용 메모 삭제 실패의 알림 모달과 재조회 여부를 정한다.
 *
 * 404(`SHARED_MEMO_NOT_FOUND`)는 다른 직원이 먼저 지웠거나 30일이 지나 사라진 안내로 보여 준다.
 */
export function sharedMemoDeleteFailedModal(
  error: unknown,
): SharedMemoFailureNotice {
  if (error instanceof HostError && error.code === "SHARED_MEMO_NOT_FOUND") {
    return {
      modal: {
        tone: "info",
        title: "이미 지워진 메모",
        callout: error.message,
        note: "목록을 새로 불러왔습니다.",
      },
      shouldRefetch: true,
    };
  }
  const reason =
    error instanceof Error ? error.message : "공용 메모를 삭제하지 못했습니다";
  const rejectedByServer =
    error instanceof HostError && error.status >= 400 && error.status < 500;
  if (rejectedByServer) {
    return {
      modal: failureModal("공용 메모 삭제 실패", reason),
      shouldRefetch: false,
    };
  }
  return {
    modal: failureModal("공용 메모 삭제 실패", reason, {
      note: "삭제됐는지 확인하지 못했습니다. 목록을 확인한 뒤 다시 해 주세요.",
    }),
    shouldRefetch: true,
  };
}
