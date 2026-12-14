import { useLayoutEffect, useRef } from "react";
import styles from "./OrganizationName.module.css";

/** {@link OrganizationName}의 표시 위치. */
export type OrganizationNameVariant = "sidebar" | "panel";

type FitSize = "xl" | "lg" | "md" | "sm";

const SIZE_STEPS: Record<OrganizationNameVariant, readonly FitSize[]> = {
  sidebar: ["lg", "md", "sm"],
  panel: ["xl", "lg", "md", "sm"],
};

const MAX_LINES = 2;
const WIDTH_TOLERANCE_PX = 1;
const HEIGHT_TOLERANCE_PX = 2;
const FALLBACK_LINE_HEIGHT_RATIO = 1.3;

function resolvedLineHeight(element: HTMLElement): number {
  const computed = getComputedStyle(element);
  const parsedLineHeight = Number.parseFloat(computed.lineHeight);
  if (Number.isFinite(parsedLineHeight) && parsedLineHeight > 0) {
    return parsedLineHeight;
  }
  const fontSize = Number.parseFloat(computed.fontSize);
  return (
    (Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16) *
    FALLBACK_LINE_HEIGHT_RATIO
  );
}

/**
 * 요소가 띄어쓰기 기준 줄바꿈(`word-break: keep-all`)을 지키면서
 * 최대 2줄 안에 들어가도록 글자 크기를 단계별로 맞춘다.
 *
 * 최소 크기(`14px`)에서도 넘칠 때만 2줄 말줄임(`data-clamped="true"`)을 켠다.
 */
function fitOrganizationName(
  element: HTMLElement,
  variant: OrganizationNameVariant,
): void {
  const steps = SIZE_STEPS[variant];
  if (element.clientWidth === 0) {
    element.dataset.size = steps[0];
    element.dataset.clamped = "false";
    delete element.dataset.measuring;
    return;
  }

  element.dataset.measuring = "true";
  element.dataset.clamped = "false";

  let fitted = false;
  for (const step of steps) {
    element.dataset.size = step;
    const lineHeight = resolvedLineHeight(element);
    const fitsWidth =
      element.scrollWidth <= element.clientWidth + WIDTH_TOLERANCE_PX;
    const fitsLines =
      element.scrollHeight <= lineHeight * MAX_LINES + HEIGHT_TOLERANCE_PX;
    if (fitsWidth && fitsLines) {
      fitted = true;
      break;
    }
  }

  delete element.dataset.measuring;
  element.dataset.clamped = fitted ? "false" : "true";
}

/** {@link OrganizationName}의 속성. */
export interface OrganizationNameProps {
  /** 표시할 기관 이름(BR-O1, 1~40자). */
  name: string;
  /** `"sidebar"`는 왼쪽 메뉴(18→16→14px), `"panel"`은 로그인 좌측 패널(22→18→16→14px). */
  variant: OrganizationNameVariant;
}

/**
 * 왼쪽 메뉴와 로그인 화면에서 기관 이름을 띄어쓰기 기준으로 최대 2줄까지 보여 주는 부품.
 *
 * 어절이 가로 폭을 넘거나 2줄을 넘으면 최소 14px까지 글자 크기를 단계별로 줄이고,
 * 그래도 넘칠 때만 2줄 끝을 말줄임("…") 처리한다. 마우스를 올리면 `title`로 전체 이름이 보인다.
 */
export function OrganizationName({ name, variant }: OrganizationNameProps) {
  const elementRef = useRef<HTMLParagraphElement & HTMLSpanElement>(null);
  const defaultSize = SIZE_STEPS[variant][0];

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) {
      return;
    }

    let disposed = false;
    const runFit = () => {
      if (!disposed) {
        fitOrganizationName(element, variant);
      }
    };

    runFit();

    const target = element.parentElement ?? element;
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(runFit) : null;
    observer?.observe(target);

    void document.fonts?.ready.then(runFit);

    return () => {
      disposed = true;
      observer?.disconnect();
    };
  }, [name, variant]);

  const className = [
    styles.name,
    variant === "sidebar" ? styles.sidebar : styles.panel,
  ].join(" ");

  if (variant === "panel") {
    return (
      <p
        ref={elementRef}
        className={className}
        title={name}
        data-size={defaultSize}
        data-clamped="false"
      >
        {name}
      </p>
    );
  }

  return (
    <span
      ref={elementRef}
      className={className}
      title={name}
      data-size={defaultSize}
      data-clamped="false"
    >
      {name}
    </span>
  );
}
