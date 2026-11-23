import { describe, expect, it, vi } from "vitest";
import type { LibraryPathRow } from "../services/library-paths.js";

const row = (path: string, disabled = false): LibraryPathRow => ({
  path,
  disabled,
  offline: false,
  lastScannedAt: null,
  lastGameCount: null,
});

const state: { rows: LibraryPathRow[] } = {
  rows: [row("C:\\a"), row("C:\\b", true), row("C:\\c")],
};

vi.mock("../services/library-paths.js", () => ({
  listLibraryPaths: async () => state.rows,
}));

import { getActiveLibraryPaths } from "./library-paths.js";

describe("getActiveLibraryPaths", () => {
  it("비활성 경로를 제외해야 한다", async () => {
    expect(await getActiveLibraryPaths()).toEqual(["C:\\a", "C:\\c"]);
  });

  it("비활성 목록이 비어 있으면 전체를 돌려줘야 한다", async () => {
    state.rows = [row("C:\\a"), row("C:\\b"), row("C:\\c")];
    expect(await getActiveLibraryPaths()).toEqual(["C:\\a", "C:\\b", "C:\\c"]);
  });
});
