import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

/**
 * useNonGameHintListener 테스트 — 건너뛴 영상·음성 폴더 안내 토스트
 * 실행: pnpm test src/renderer/composables/__tests__/useNonGameHintListener.test.ts
 */

vi.mock("vue-sonner", () => ({
  toast: { info: vi.fn() },
}));

const mockPush = vi.hoisted(() => vi.fn());
vi.mock("vue-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockMutate = vi.hoisted(() => vi.fn());
vi.mock("../useAllSettings", () => ({
  useUpdateSettings: () => ({ mutate: mockMutate }),
}));

// 진행 중인 작업 (null이면 쉬는 중)
const jobState = vi.hoisted(() => ({ isBusy: { value: false } }));
vi.mock("../useJobStatus", () => ({
  useJobStatus: () => ({ isBusy: jobState.isBusy }),
}));

import { toast } from "vue-sonner";
import { useNonGameHintListener } from "../useNonGameHintListener";

type Listener = (payload: any) => void;
let listeners: Record<string, Listener>;

/** 토스트에 넘긴 옵션 (마지막 호출) */
function lastToastOptions(): any {
  const calls = vi.mocked(toast.info).mock.calls;
  return calls[calls.length - 1][1];
}

describe("useNonGameHintListener", () => {
  let scope: ReturnType<typeof effectScope>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    jobState.isBusy.value = false;
    listeners = {};
    (globalThis as any).window = {
      api: {
        on: vi.fn((channel: string, cb: Listener) => {
          listeners[channel] = cb;
        }),
        removeListener: vi.fn((channel: string) => {
          delete listeners[channel];
        }),
      },
    };
    scope = effectScope();
    scope.run(() => useNonGameHintListener());
  });

  afterEach(() => {
    scope.stop();
  });

  it("건너뛴 폴더 수를 토스트로 알린다", () => {
    listeners.nonGameContentSkipped({ count: 2 });

    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.info).mock.calls[0][0]).toBe(
      "영상·음성 작품 폴더 2개를 건너뛰었어요",
    );
    expect(lastToastOptions().description).toBe(
      "설정에서 '비게임 콘텐츠 인식'을 켜면 함께 정리돼요",
    );
    // 연달아 와도 쌓이지 않고 같은 토스트를 바꾸도록 고정 id를 쓴다
    expect(lastToastOptions().id).toBe("non-game-content-hint");
  });

  it("좁은 토스트에서 한글 단어가 중간에 끊기지 않게 한다", () => {
    listeners.nonGameContentSkipped({ count: 2 });

    expect(lastToastOptions().classes).toEqual({
      title: "break-keep",
      description: "break-keep",
    });
  });

  it("설정 열기를 누르면 비게임 콘텐츠 카드로 이동하고 기록은 남기지 않는다", () => {
    listeners.nonGameContentSkipped({ count: 2 });

    const { action } = lastToastOptions();
    expect(action.label).toBe("설정 열기");
    action.onClick();

    expect(mockPush).toHaveBeenCalledWith({
      path: "/settings",
      query: { focus: "non-game" },
    });
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it("다시 보지 않기를 누르면 설정에 기록한다", () => {
    listeners.nonGameContentSkipped({ count: 2 });

    const { cancel } = lastToastOptions();
    expect(cancel.label).toBe("다시 보지 않기");
    cancel.onClick();

    expect(mockMutate).toHaveBeenCalledWith({
      nonGameContentHintDismissed: true,
    });
  });

  it("동기화 중에 오면 미뤘다가 동기화가 끝난 뒤 완료 토스트 위에 띄운다", () => {
    vi.useFakeTimers();
    jobState.isBusy.value = true;

    listeners.nonGameContentSkipped({ count: 3 });
    expect(toast.info).not.toHaveBeenCalled();

    listeners.jobFinished({ kind: "sync", ok: true });
    // 완료 토스트(useJobEvents)가 먼저 뜬 다음에 띄워 위에 보이게 한다
    expect(toast.info).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.info).mock.calls[0][0]).toBe(
      "영상·음성 작품 폴더 3개를 건너뛰었어요",
    );
  });

  it("미룬 안내가 없으면 작업이 끝나도 아무것도 띄우지 않는다", () => {
    vi.useFakeTimers();

    listeners.jobFinished({ kind: "collect", ok: true });
    vi.runAllTimers();

    expect(toast.info).not.toHaveBeenCalled();
  });

  it("스코프가 끝나면 리스너를 뗀다", () => {
    scope.stop();

    expect(window.api.removeListener).toHaveBeenCalledWith(
      "nonGameContentSkipped",
      expect.any(Function),
    );
  });
});
