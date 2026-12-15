import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getPath: () => "/mock/userData", isPackaged: false },
}));

vi.mock("../db/db-manager.js", () => ({ db: {} }));

vi.mock("../utils/image-path.js", () => ({
  toAbsolutePath: (p: string | null) => p,
}));

import { buildGameItems } from "./home-utils.js";

const emptyRelations = {
  makers: new Map<string, string[]>(),
  categories: new Map<string, string[]>(),
  tags: new Map<string, string[]>(),
};

const baseRow = {
  path: "/games/a",
  title: "A",
  originalTitle: "a",
  source: "/library",
  thumbnail: null,
  executablePath: null,
  isCompressFile: 0 as const,
  publishDate: null,
  translatedTitle: null,
  translationSource: null,
  rating: null,
};

describe("buildGameItems — 날짜 필드", () => {
  it("DEFAULT CURRENT_TIMESTAMP 문자열(UTC)을 같은 순간으로 해석해야 한다", () => {
    const [item] = buildGameItems(
      [{ ...baseRow, createdAt: "2024-05-31 23:30:00" }],
      emptyRelations,
    );
    expect(item.createdAt?.toISOString()).toBe("2024-05-31T23:30:00.000Z");
  });

  it("epoch ms 정수는 그대로 Date로 바꿔야 한다", () => {
    const ms = Date.UTC(2024, 5, 1, 12, 0);
    const [item] = buildGameItems(
      [{ ...baseRow, publishDate: ms, lastPlayedAt: ms, updatedAt: ms }],
      emptyRelations,
    );
    expect(item.publishDate?.getTime()).toBe(ms);
    expect(item.lastPlayedAt?.getTime()).toBe(ms);
    expect(item.updatedAt?.getTime()).toBe(ms);
    expect(item.createdAt).toBeNull();
  });
});
