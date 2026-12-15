/**
 * 전역 단축키 판별 도우미
 */

// reka-ui 오버레이는 열림 상태를 data-state로 표시한다. 검색 자동완성처럼 직접 만든 목록 팝업은 열려 있을 때만 렌더링된다
export const OPEN_OVERLAY_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[role="menu"][data-state="open"]',
  '[role="listbox"]:not([data-state="closed"])',
].join(", ");

export function hasOpenOverlay(
  root: Pick<ParentNode, "querySelector"> = document,
): boolean {
  return root.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

/** 글자를 입력·선택하는 요소인지 (여기서는 Ctrl+A 같은 단축키를 가로채지 않는다) */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  return (
    el.isContentEditable === true ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

type EscapeEvent = Pick<
  KeyboardEvent,
  "key" | "defaultPrevented" | "isComposing"
>;

/**
 * 다른 곳에서 처리하지 않은 ESC에만 창을 내리는 keydown 핸들러 (window 캡처 단계에 등록)
 *
 * reka-ui는 preventDefault 없이 오버레이를 닫으므로 열림 여부는 디스패치가 시작될 때 기록하고,
 * 자동완성·다중 선택 해제처럼 preventDefault로 ESC를 소비한 핸들러는 모든 리스너가 끝난 뒤 확인한다
 */
export function createEscapeMinimizer(options: {
  minimize: () => void;
  hasOpenOverlay?: () => boolean;
  defer?: (fn: () => void) => void;
}): (event: EscapeEvent) => void {
  const overlayOpen = options.hasOpenOverlay ?? (() => hasOpenOverlay());
  const defer = options.defer ?? ((fn) => setTimeout(fn, 0));

  return (event) => {
    if (event.key !== "Escape" || event.isComposing) return;
    if (overlayOpen()) return;
    defer(() => {
      if (!event.defaultPrevented) options.minimize();
    });
  };
}
