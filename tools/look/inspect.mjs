/**
 * 브라우저 안에서 화면의 넘침(overflow)과 겹침(overlap)을 찾는다.
 * 의도된 스크롤 컨테이너, 말줄임, 고정/덮개 층, 열린 dialog 바깥, 화면 읽기용 숨김은 제외한다.
 */
export async function inspectLayout(page) {
  return page.evaluate(() => {
    const TOLERANCE = 1;
    const MAX_ITEMS = 20;

    function describeElement(el) {
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute("role");
      const rawText = (el.textContent || "").replace(/\s+/g, " ").trim();
      const text = rawText.length > 24 ? `${rawText.slice(0, 24)}…` : rawText;
      const aria = el.getAttribute("aria-label");
      const parts = [tag];
      if (role) parts.push(`[role=${role}]`);
      if (aria) parts.push(`"${aria}"`);
      else if (text) parts.push(`"${text}"`);
      return parts.join(" ");
    }

    function isSrOnlyOrHidden(el, style, rect) {
      if (style.display === "none" || style.visibility === "hidden") {
        return true;
      }
      if (Number.parseFloat(style.opacity) === 0) {
        return true;
      }
      if (rect.width <= TOLERANCE || rect.height <= TOLERANCE) {
        return true;
      }
      const clip = style.clip || "";
      const clipPath = style.clipPath || "";
      if (
        clip.includes("rect(0px, 0px, 0px, 0px)") ||
        clipPath.includes("inset(50%)") ||
        clipPath.includes("inset(100%)")
      ) {
        return true;
      }
      // 빈 status 라이브 영역(ToastStack 등)은 화면에 보이지 않으므로 제외
      if (
        el.getAttribute("role") === "status" &&
        !(el.textContent || "").trim()
      ) {
        return true;
      }
      return false;
    }

    function isVisibleRect(rect) {
      return (
        rect.width > TOLERANCE &&
        rect.height > TOLERANCE &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth
      );
    }

    function isScrollContainer(style, axis) {
      const val = axis === "x" ? style.overflowX : style.overflowY;
      return val === "auto" || val === "scroll";
    }

    function isClippedOverflow(style, axis) {
      const val = axis === "x" ? style.overflowX : style.overflowY;
      return val === "hidden" || val === "clip";
    }

    function hasScrollableAncestor(el, axis) {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const s = getComputedStyle(cur);
        if (isClippedOverflow(s, axis)) {
          return false;
        }
        if (isScrollContainer(s, axis)) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    function isEllipsisOrClamped(el, style) {
      if (style.textOverflow === "ellipsis") {
        return true;
      }
      if (el.getAttribute("data-clamped") === "true") {
        return true;
      }
      const lineClamp = style.webkitLineClamp;
      if (lineClamp && lineClamp !== "none" && lineClamp !== "unset") {
        return true;
      }
      return false;
    }

    function isInsideClippedScroll(el, rect) {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const s = getComputedStyle(cur);
        const clipsX =
          s.overflowX === "auto" ||
          s.overflowX === "scroll" ||
          s.overflowX === "hidden" ||
          s.overflowX === "clip";
        const clipsY =
          s.overflowY === "auto" ||
          s.overflowY === "scroll" ||
          s.overflowY === "hidden" ||
          s.overflowY === "clip";
        if (clipsX || clipsY) {
          const pr = cur.getBoundingClientRect();
          if (
            clipsX &&
            (rect.right <= pr.left + TOLERANCE ||
              rect.left >= pr.right - TOLERANCE)
          ) {
            return true;
          }
          if (
            clipsY &&
            (rect.bottom <= pr.top + TOLERANCE ||
              rect.top >= pr.bottom - TOLERANCE)
          ) {
            return true;
          }
        }
        cur = cur.parentElement;
      }
      return false;
    }

    function getOverlayRoot(el) {
      let cur = el;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const pos = getComputedStyle(cur).position;
        if (pos === "fixed" || pos === "sticky") {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }

    const openDialogs = Array.from(document.querySelectorAll("dialog[open]"));
    const topDialog =
      openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : null;
    const scopeRoot = topDialog || document.body;

    const overflow = [];

    // 1. 문서 루트 가로 넘침
    if (
      !topDialog &&
      document.documentElement.scrollWidth > window.innerWidth + TOLERANCE
    ) {
      overflow.push(
        `document 가로 넘침 (${document.documentElement.scrollWidth} > ${window.innerWidth})`,
      );
    }

    const overflowSelector =
      "div, h1, h2, h3, h4, p, span, a, button, label, th, td, li, [role='tab'], [role='button']";
    const candidates = Array.from(
      scopeRoot.querySelectorAll(overflowSelector),
    );
    for (const el of candidates) {
      if (overflow.length >= MAX_ITEMS) {
        break;
      }
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (isSrOnlyOrHidden(el, style, rect) || !isVisibleRect(rect)) {
        continue;
      }
      if (isInsideClippedScroll(el, rect)) {
        continue;
      }
      if (isEllipsisOrClamped(el, style)) {
        continue;
      }
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      const isInteractive = el.matches("a, button, [role='tab'], [role='button']");
      if (!hasDirectText && !isInteractive) {
        continue;
      }
      const skipOverflowX =
        isScrollContainer(style, "x") ||
        (!isClippedOverflow(style, "x") && hasScrollableAncestor(el, "x"));
      const skipOverflowY =
        isScrollContainer(style, "y") ||
        (!isClippedOverflow(style, "y") && hasScrollableAncestor(el, "y"));

      if (!skipOverflowX && el.scrollWidth > el.clientWidth + TOLERANCE) {
        overflow.push(
          `${describeElement(el)} 가로 넘침 (${el.scrollWidth} > ${el.clientWidth})`,
        );
      } else if (
        !skipOverflowY &&
        el.clientHeight > 0 &&
        el.scrollHeight > el.clientHeight + TOLERANCE
      ) {
        overflow.push(
          `${describeElement(el)} 세로 넘침 (${el.scrollHeight} > ${el.clientHeight})`,
        );
      }
    }

    // 2. 요소 겹침
    const overlapSelector =
      "button, a, input, select, textarea, [role='button'], [role='tab'], h1, h2, h3, h4, p, span, label, th, td";
    const overlapCandidates = [];
    for (const el of scopeRoot.querySelectorAll(overlapSelector)) {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (isSrOnlyOrHidden(el, style, rect) || !isVisibleRect(rect)) {
        continue;
      }
      if (isInsideClippedScroll(el, rect)) {
        continue;
      }
      const isInteractive = el.matches(
        "button, a, input, select, textarea, [role='button'], [role='tab']",
      );
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      if (!isInteractive && !hasDirectText) {
        continue;
      }
      overlapCandidates.push({
        el,
        rect,
        overlayRoot: getOverlayRoot(el),
      });
    }

    const overlap = [];
    for (let i = 0; i < overlapCandidates.length; i++) {
      if (overlap.length >= MAX_ITEMS) {
        break;
      }
      const a = overlapCandidates[i];
      for (let j = i + 1; j < overlapCandidates.length; j++) {
        if (overlap.length >= MAX_ITEMS) {
          break;
        }
        const b = overlapCandidates[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) {
          continue;
        }
        // 일반 흐름과 고정/덮개 층(ToastStack, StatusBand, sticky 헤더 등) 사이는 제외
        // 서로 다른 고정 층끼리는 겹침을 잡는다
        if (
          (a.overlayRoot === null) !== (b.overlayRoot === null)
        ) {
          continue;
        }
        const ix =
          Math.min(a.rect.right, b.rect.right) -
          Math.max(a.rect.left, b.rect.left);
        const iy =
          Math.min(a.rect.bottom, b.rect.bottom) -
          Math.max(a.rect.top, b.rect.top);
        if (ix > TOLERANCE && iy > TOLERANCE) {
          overlap.push(
            `${describeElement(a.el)} <-> ${describeElement(b.el)} (${Math.round(ix)}x${Math.round(iy)}px)`,
          );
        }
      }
    }

    return { overflow, overlap };
  });
}
