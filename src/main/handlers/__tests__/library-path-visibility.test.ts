import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * libraryPathVisibility 핸들러 유닛 테스트
 * 실행: pnpm test -- src/main/handlers/__tests__/library-path-visibility.test.ts
 *
 * DB를 사용하지 않고 경로 모듈만 모킹하므로 DB 모킹이 필요 없습니다.
 */

// ========== 모듈 모킹 ==========

// electron 모듈 모킹
vi.mock("electron", () => ({
  app: { getPath: () => "/mock/userData", isPackaged: false },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

// 경로 정규화를 identity 함수로 모킹 (경로: test → libraryPathVisibility → lib)
vi.mock("../../lib/normalize-path.js", () => ({
  normalizePath: (p: string) => p,
  resolvePathLexically: (p: string) => p,
}));

// 라이브러리 경로 모듈 모킹 — 인라인 팩토리로 호이스팅 문제 해결
vi.mock("../../services/library-paths.js", () => ({
  getDisabledLibraryPaths: vi.fn(async () => []),
  toggleLibraryPathDisabled: vi.fn(async () => false),
  setAllLibraryPathsDisabled: vi.fn(async () => []),
}));

// 모킹 후 import (vi.mock 호이스팅)
import * as libraryPaths from "../../services/library-paths.js";
import {
  getDisabledLibraryPathsHandler,
  setAllLibraryPathsDisabledHandler,
  toggleLibraryPathVisibilityHandler,
} from "../libraryPathVisibility.js";

beforeEach(() => {
  vi.clearAllMocks();
});

// ============================================
// getDisabledLibraryPathsHandler
// ============================================
describe("getDisabledLibraryPathsHandler", () => {
  it("store에서 비활성화된 경로 목록을 반환해야 한다", async () => {
    const disabledPaths = ["/games/path-a", "/games/path-b"];
    vi.mocked(libraryPaths.getDisabledLibraryPaths).mockResolvedValue(
      disabledPaths,
    );

    const result = await getDisabledLibraryPathsHandler({} as any);

    expect(libraryPaths.getDisabledLibraryPaths).toHaveBeenCalledOnce();
    expect(result.paths).toEqual(disabledPaths);
  });

  it("빈 배열도 정상 반환해야 한다", async () => {
    vi.mocked(libraryPaths.getDisabledLibraryPaths).mockResolvedValue([]);

    const result = await getDisabledLibraryPathsHandler({} as any);

    expect(libraryPaths.getDisabledLibraryPaths).toHaveBeenCalledOnce();
    expect(result.paths).toEqual([]);
  });
});

// ============================================
// toggleLibraryPathVisibilityHandler
// ============================================
describe("toggleLibraryPathVisibilityHandler", () => {
  it("경로를 정규화하여 store에 전달해야 한다", async () => {
    const inputPath = "/games/test-path";
    vi.mocked(libraryPaths.toggleLibraryPathDisabled).mockResolvedValue(true);

    await toggleLibraryPathVisibilityHandler({} as any, { path: inputPath });

    // 정규화가 identity 모킹이므로 원본 경로 그대로 전달됨
    expect(libraryPaths.toggleLibraryPathDisabled).toHaveBeenCalledWith(
      inputPath,
    );
  });

  it("toggleLibraryPathDisabled의 반환값을 isDisabled로 반환해야 한다", async () => {
    vi.mocked(libraryPaths.toggleLibraryPathDisabled).mockResolvedValue(true);

    const result = await toggleLibraryPathVisibilityHandler({} as any, {
      path: "/games/test-path",
    });

    expect(result.isDisabled).toBe(true);
  });

  it("결과에 정규화된 경로가 포함되어야 한다", async () => {
    const inputPath = "/games/test-path";
    vi.mocked(libraryPaths.toggleLibraryPathDisabled).mockResolvedValue(false);

    const result = await toggleLibraryPathVisibilityHandler({} as any, {
      path: inputPath,
    });

    // 정규화가 identity 모킹이므로 입력 경로와 동일
    expect(result.path).toBe(inputPath);
    expect(result.isDisabled).toBe(false);
  });
});

// ============================================
// setAllLibraryPathsDisabledHandler
// ============================================
describe("setAllLibraryPathsDisabledHandler", () => {
  it("enabled=true를 store에 전달해야 한다", async () => {
    vi.mocked(libraryPaths.setAllLibraryPathsDisabled).mockResolvedValue([]);

    await setAllLibraryPathsDisabledHandler({} as any, { enabled: true });

    expect(libraryPaths.setAllLibraryPathsDisabled).toHaveBeenCalledWith(true);
  });

  it("enabled=false를 store에 전달해야 한다", async () => {
    vi.mocked(libraryPaths.setAllLibraryPathsDisabled).mockResolvedValue([]);

    await setAllLibraryPathsDisabledHandler({} as any, { enabled: false });

    expect(libraryPaths.setAllLibraryPathsDisabled).toHaveBeenCalledWith(false);
  });

  it("store 반환값과 enabled를 결과에 포함해야 한다", async () => {
    const disabled = ["/games/a", "/games/b"];
    vi.mocked(libraryPaths.setAllLibraryPathsDisabled).mockResolvedValue(
      disabled,
    );

    const result = await setAllLibraryPathsDisabledHandler({} as any, {
      enabled: false,
    });

    expect(result.enabled).toBe(false);
    expect(result.disabledPaths).toEqual(disabled);
  });
});
