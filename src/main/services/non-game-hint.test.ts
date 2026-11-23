import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 비게임 콘텐츠 안내 이벤트 단위 테스트
 * 실행: pnpm test src/main/services/non-game-hint.test.ts
 */

const mockBroadcast = vi.hoisted(() => vi.fn());
vi.mock("../utils/broadcast.js", () => ({
  broadcast: mockBroadcast,
}));

const store = vi.hoisted(() => ({
  getSetting: vi.fn(),
  setSetting: vi.fn(),
  getEnableNonGameContent: vi.fn(),
}));
vi.mock("../store.js", () => store);

import { notifyNonGameContentSkipped } from "./non-game-hint.js";

beforeEach(() => {
  vi.clearAllMocks();
  store.getEnableNonGameContent.mockResolvedValue(false);
  store.getSetting.mockResolvedValue(undefined);
});

describe("notifyNonGameContentSkipped", () => {
  it("건너뛴 폴더가 없으면 알리지 않는다", async () => {
    await notifyNonGameContentSkipped(0);

    expect(mockBroadcast).not.toHaveBeenCalled();
  });

  it("설정이 꺼져 있고 다시 보지 않기를 누르지 않았으면 개수를 알린다", async () => {
    await notifyNonGameContentSkipped(3);

    expect(mockBroadcast).toHaveBeenCalledTimes(1);
    expect(mockBroadcast).toHaveBeenCalledWith("nonGameContentSkipped", {
      count: 3,
    });
    expect(store.getSetting).toHaveBeenCalledWith(
      "nonGameContentHintDismissed",
    );
  });

  it("다시 보지 않기를 눌렀으면 알리지 않는다", async () => {
    store.getSetting.mockResolvedValue(true);

    await notifyNonGameContentSkipped(3);

    expect(mockBroadcast).not.toHaveBeenCalled();
  });

  it("설정이 켜져 있으면 알리지 않는다", async () => {
    store.getEnableNonGameContent.mockResolvedValue(true);

    await notifyNonGameContentSkipped(3);

    expect(mockBroadcast).not.toHaveBeenCalled();
  });

  it("다시 보지 않기 기록은 렌더러가 하므로 여기서는 쓰지 않는다", async () => {
    await notifyNonGameContentSkipped(3);
    store.getSetting.mockResolvedValue(true);
    await notifyNonGameContentSkipped(3);

    expect(store.setSetting).not.toHaveBeenCalled();
  });
});
