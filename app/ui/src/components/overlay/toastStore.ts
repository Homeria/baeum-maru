/** 완료 알림(알약 토스트)이 유지되는 시간(ms). */
export const TOAST_AUTO_DISMISS_MS = 4000;

/** 아래 가운데에 한 번에 하나만 뜨는 완료 알림(알약). */
export interface AutoToastItem {
  /** 굵게 표시할 '한 일'(예: "회원 추가"). */
  title?: string;
  message: string;
  /** 같은 문구가 다시 와도 타이머를 초기화하고 화면 읽기 프로그램이 다시 읽게 하는 번호. */
  revision: number;
}

/** 토스트 층의 위치 설정. */
export interface ToastLayout {
  /** 공개 참관 모드 활성화 여부. 참이면 완료 알약을 아래 가운데 88px로 올린다. */
  audienceMode: boolean;
}

/** 기본 토스트 층 설정. */
export const DEFAULT_TOAST_LAYOUT: ToastLayout = {
  audienceMode: false,
};
