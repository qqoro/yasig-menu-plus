import { describe, expect, it, vi } from "vitest";
import {
  createEscapeMinimizer,
  hasOpenOverlay,
  isEditableTarget,
  OPEN_OVERLAY_SELECTOR,
} from "../keyboard";

describe("isEditableTarget", () => {
  it("입력란·여러 줄 입력란·선택 상자·편집 가능 요소는 편집 대상", () => {
    expect(isEditableTarget({ tagName: "INPUT" } as never)).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" } as never)).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" } as never)).toBe(true);
    expect(
      isEditableTarget({ tagName: "DIV", isContentEditable: true } as never),
    ).toBe(true);
  });

  it("일반 요소와 null은 편집 대상이 아님", () => {
    expect(
      isEditableTarget({
        tagName: "BUTTON",
        isContentEditable: false,
      } as never),
    ).toBe(false);
    expect(isEditableTarget({ tagName: "BODY" } as never)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe("hasOpenOverlay", () => {
  it("열린 오버레이 셀렉터로 조회한 결과가 있으면 true", () => {
    const querySelector = vi.fn().mockReturnValue({});
    expect(hasOpenOverlay({ querySelector })).toBe(true);
    expect(querySelector).toHaveBeenCalledWith(OPEN_OVERLAY_SELECTOR);
  });

  it("조회 결과가 없으면 false", () => {
    expect(hasOpenOverlay({ querySelector: () => null })).toBe(false);
  });

  it("확인창·메뉴·목록 팝업도 오버레이로 본다", () => {
    expect(OPEN_OVERLAY_SELECTOR).toContain('[role="alertdialog"]');
    expect(OPEN_OVERLAY_SELECTOR).toContain('[role="menu"]');
    expect(OPEN_OVERLAY_SELECTOR).toContain('[role="listbox"]');
  });
});

describe("createEscapeMinimizer", () => {
  function setup(overlayOpen = false) {
    const minimize = vi.fn();
    const deferred: Array<() => void> = [];
    const handle = createEscapeMinimizer({
      minimize,
      hasOpenOverlay: () => overlayOpen,
      defer: (fn) => deferred.push(fn),
    });
    const flush = () => deferred.splice(0).forEach((fn) => fn());
    return { minimize, handle, flush };
  }

  function escape(): {
    key: string;
    defaultPrevented: boolean;
    isComposing: boolean;
  } {
    return { key: "Escape", defaultPrevented: false, isComposing: false };
  }

  it("아무도 처리하지 않은 ESC는 창을 내린다", () => {
    const { minimize, handle, flush } = setup();
    handle(escape());
    flush();
    expect(minimize).toHaveBeenCalledTimes(1);
  });

  it("키를 누른 시점에 오버레이가 열려 있으면 내리지 않는다", () => {
    const { minimize, handle, flush } = setup(true);
    handle(escape());
    flush();
    expect(minimize).not.toHaveBeenCalled();
  });

  it("나중에 실행된 핸들러가 preventDefault하면 내리지 않는다", () => {
    const { minimize, handle, flush } = setup();
    const event = escape();
    handle(event);
    // 자동완성 닫기·다중 선택 해제가 캡처 이후에 처리
    event.defaultPrevented = true;
    flush();
    expect(minimize).not.toHaveBeenCalled();
  });

  it("IME 조합 중인 ESC와 다른 키는 무시", () => {
    const { minimize, handle, flush } = setup();
    handle({ ...escape(), isComposing: true });
    handle({ ...escape(), key: "Enter" });
    flush();
    expect(minimize).not.toHaveBeenCalled();
  });
});
