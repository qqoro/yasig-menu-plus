import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("fs", () => ({
  realpathSync: {
    native: vi.fn(),
  },
}));

vi.mock("fs/promises", () => ({
  realpath: vi.fn(),
}));

import { realpathSync } from "fs";
import { realpath } from "fs/promises";
const mockRealpathNative = vi.mocked(realpathSync.native);
const mockRealpath = vi.mocked(realpath);

import {
  normalizePath,
  normalizePathAsync,
  resolvePathLexically,
} from "./normalize-path.js";

describe("resolvePathLexically", () => {
  it("디스크에 접근하지 않고 구분자 통일·끝 구분자만 정리", () => {
    expect(resolvePathLexically(" C:/Games/ ")).toBe("C:\\Games");
    expect(resolvePathLexically("C:/")).toBe("C:\\");
    expect(mockRealpathNative).not.toHaveBeenCalled();
  });
});

describe("normalizePathAsync", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("실제 경로의 대소문자를 반영", async () => {
    mockRealpath.mockResolvedValue("C:\\Games");
    await expect(normalizePathAsync("c:/games")).resolves.toBe("C:\\Games");
  });

  it("응답이 없는 경로(끊긴 네트워크 드라이브)는 시간 제한 뒤 입력 기준 경로로", async () => {
    mockRealpath.mockReturnValue(new Promise<string>(() => {}));
    await expect(normalizePathAsync("Z:/Lib", 10)).resolves.toBe("Z:\\Lib");
  });

  it("없는 경로는 입력 기준 경로로", async () => {
    mockRealpath.mockRejectedValue(new Error("ENOENT"));
    await expect(normalizePathAsync("C:/None/")).resolves.toBe("C:\\None");
  });
});

describe("normalizePath", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("경로가 존재하면 realpathSync.native 결과를 반환한다", () => {
    mockRealpathNative.mockReturnValue("C:\\Games");
    expect(normalizePath("c:/games")).toBe("C:\\Games");
  });

  it("경로가 존재하지 않으면 path.resolve fallback을 사용한다", () => {
    mockRealpathNative.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const result = normalizePath("C:/NonExistent/Path");
    expect(result).toMatch(/^[A-Z]:\\/);
    expect(result).toContain("NonExistent");
    expect(result).toContain("Path");
  });

  it("끝 구분자를 제거한다", () => {
    mockRealpathNative.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const result = normalizePath("C:/Games/");
    expect(result).not.toMatch(/[\\/]$/);
  });

  it("루트 드라이브의 구분자는 유지한다", () => {
    mockRealpathNative.mockReturnValue("C:\\");
    expect(normalizePath("C:/")).toBe("C:\\");
  });
});
