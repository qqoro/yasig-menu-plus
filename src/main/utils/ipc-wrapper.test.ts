import { describe, expect, it, vi } from "vitest";

const { logError } = vi.hoisted(() => ({ logError: vi.fn() }));
vi.mock("./logger.js", () => ({
  createLogger: () => ({ error: logError, warn: vi.fn() }),
}));

import { registerIpc, wrapIpcHandler } from "./ipc-wrapper.js";

const event = {} as Electron.IpcMainInvokeEvent;

function captureHandle() {
  const handle = vi.fn();
  return {
    ipc: { handle },
    registered: () => handle.mock.calls[0][1],
  };
}

describe("registerIpc", () => {
  it("감싸지 않은 핸들러는 감싸서, 실패하면 오류를 로그로 남기고 다시 던짐", async () => {
    logError.mockClear();
    const { ipc, registered } = captureHandle();
    registerIpc(ipc, "toggleFavorite", async () => {
      throw new Error("db locked");
    });

    await expect(registered()(event, {})).rejects.toThrow("db locked");
    expect(logError).toHaveBeenCalledOnce();
    expect(logError.mock.calls[0][0]).toContain("toggleFavorite");
  });

  it("이미 wrapIpcHandler로 감싼 핸들러는 다시 감싸지 않아 로그가 한 번만 남음", async () => {
    logError.mockClear();
    const { ipc, registered } = captureHandle();
    const wrapped = wrapIpcHandler("addLibraryPath", async () => {
      throw new Error("invalid");
    });
    registerIpc(ipc, "addLibraryPath", wrapped);

    expect(registered()).toBe(wrapped);
    await expect(registered()(event, {})).rejects.toThrow("invalid");
    expect(logError).toHaveBeenCalledOnce();
  });

  it("인자를 모두 그대로 넘김", async () => {
    const { ipc, registered } = captureHandle();
    const handler = vi.fn(async (_e: unknown, a: number, b: number) => a + b);
    registerIpc(ipc, "sum", handler);

    await expect(registered()(event, 1, 2)).resolves.toBe(3);
  });
});
