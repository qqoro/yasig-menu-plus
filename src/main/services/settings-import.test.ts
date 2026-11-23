import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "fs";
import type { Knex } from "knex";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "../db/test-utils.js";

/**
 * 기존 settings.json → DB 이전 테스트
 * 실행: pnpm test src/main/services/settings-import.test.ts
 *
 * 경로는 존재하지 않는 드라이브(Q:)를 써서 normalizePath 결과를 결정적으로 만든다.
 */

const dbRef: { current: Knex | null } = { current: null };

vi.mock("../db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
  dbManager: { getKnex: () => dbRef.current! },
}));

vi.mock("../utils/logger.js", () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import {
  getDisabledLibraryPaths,
  getLibraryPaths,
  getLibraryScanHistory,
  getOfflineLibraryPaths,
} from "./library-paths.js";
import { importLegacySettings } from "./settings-import.js";
import { getScanDepth, getSetting, getViewedHelpCards } from "../store.js";

const getColorTheme = () => getSetting("colorTheme");

let db: Knex;
let dir: string;

function writeSettings(content: unknown): void {
  writeFileSync(
    join(dir, "settings.json"),
    typeof content === "string" ? content : JSON.stringify(content),
  );
}

async function isMarked(): Promise<boolean> {
  return !!(await db("settings").where({ key: "settingsImportedAt" }).first());
}

beforeEach(async () => {
  db = await createTestDb();
  dbRef.current = db;
  dir = mkdtempSync(join(tmpdir(), "settings-import-"));
});

afterEach(async () => {
  await db.destroy();
  rmSync(dir, { recursive: true, force: true });
});

describe("importLegacySettings", () => {
  it("일반 설정과 경로를 이전하고 원본을 .bak으로 바꿈", async () => {
    writeSettings({
      colorTheme: "catppuccin",
      scanDepth: 3,
      libraryPaths: ["Q:\\Games", "Q:\\Lib"],
    });

    await importLegacySettings(dir);

    expect(await getColorTheme()).toBe("catppuccin");
    expect(await getScanDepth()).toBe(3);
    expect(await getLibraryPaths()).toEqual(["Q:\\Games", "Q:\\Lib"]);
    expect(existsSync(join(dir, "settings.json"))).toBe(false);
    expect(existsSync(join(dir, "settings.json.bak"))).toBe(true);
    expect(await isMarked()).toBe(true);
  });

  it("StoreSchema 밖의 키와 경로 키는 settings 테이블에 넣지 않음", async () => {
    writeSettings({
      colorTheme: "catppuccin",
      libraryPathsNormalizedAt: "2026-01-01T00:00:00.000Z",
      libraryPaths: ["Q:\\Games"],
      offlineLibraryPaths: [],
    });

    await importLegacySettings(dir);

    const keys = (await db("settings").select("key")).map((r) => r.key).sort();
    expect(keys).toEqual(["colorTheme", "settingsImportedAt"]);
  });

  it("대소문자·끝 슬래시만 다른 중복 경로는 첫 표기만 남김", async () => {
    writeSettings({ libraryPaths: ["Q:\\Games", "q:\\games\\", "Q:\\Lib"] });

    await importLegacySettings(dir);

    expect(await getLibraryPaths()).toEqual(["Q:\\Games", "Q:\\Lib"]);
  });

  it("비활성·오프라인은 표기가 달라도 같은 행에 적용, 목록 밖 경로는 버림", async () => {
    writeSettings({
      libraryPaths: ["Q:\\Games", "Q:\\Lib"],
      disabledLibraryPaths: ["q:\\games"],
      offlineLibraryPaths: ["Q:\\Old", "q:\\LIB\\"],
    });

    await importLegacySettings(dir);

    expect(await getDisabledLibraryPaths()).toEqual(["Q:\\Games"]);
    expect(await getOfflineLibraryPaths()).toEqual(["Q:\\Lib"]);
    expect(await getLibraryPaths()).toEqual(["Q:\\Games", "Q:\\Lib"]);
  });

  it("같은 경로로 묶이는 스캔 기록은 최신 것만", async () => {
    writeSettings({
      libraryPaths: ["Q:\\Games"],
      libraryScanHistory: {
        "Q:\\Games": {
          lastScannedAt: "2026-11-01T00:00:00.000Z",
          lastGameCount: 1,
        },
        "q:\\games": {
          lastScannedAt: "2026-11-20T00:00:00.000Z",
          lastGameCount: 7,
        },
        "Q:\\Gone": {
          lastScannedAt: "2026-11-21T00:00:00.000Z",
          lastGameCount: 9,
        },
      },
    });

    await importLegacySettings(dir);

    expect(await getLibraryScanHistory("Q:\\Games")).toEqual({
      lastScannedAt: "2026-11-20T00:00:00.000Z",
      lastGameCount: 7,
    });
    expect(await getLibraryPaths()).toEqual(["Q:\\Games"]);
  });

  it("문자열이 아닌 경로 항목과 배열이 아닌 키는 건너뜀", async () => {
    writeSettings({
      libraryPaths: ["Q:\\Games", 42, null],
      offlineLibraryPaths: "oops",
      libraryScanHistory: ["not", "an", "object"],
    });

    await importLegacySettings(dir);

    expect(await getLibraryPaths()).toEqual(["Q:\\Games"]);
    expect(await getOfflineLibraryPaths()).toEqual([]);
    expect(await isMarked()).toBe(true);
  });

  it("viewedHelpSections를 카드 ID로 변환", async () => {
    writeSettings({ viewedHelpSections: ["dashboard"] });

    await importLegacySettings(dir);

    expect(await getViewedHelpCards()).toEqual([
      "dashboard--overview",
      "dashboard--duplicates",
    ]);
  });

  it("viewedHelpCards가 이미 있으면 viewedHelpSections는 무시", async () => {
    writeSettings({
      viewedHelpCards: ["settings--theme"],
      viewedHelpSections: ["dashboard"],
    });

    await importLegacySettings(dir);

    expect(await getViewedHelpCards()).toEqual(["settings--theme"]);
  });

  it("깨진 JSON은 .corrupt로 바꾸고 기본값으로 시작", async () => {
    writeSettings("{oops");

    await importLegacySettings(dir);

    expect(existsSync(join(dir, "settings.json.corrupt"))).toBe(true);
    expect(existsSync(join(dir, "settings.json"))).toBe(false);
    expect(await isMarked()).toBe(true);
    expect(await getLibraryPaths()).toEqual([]);
  });

  it("JSON 최상위가 객체가 아니면 깨진 파일로 처리", async () => {
    writeSettings("[1, 2]");

    await importLegacySettings(dir);

    expect(existsSync(join(dir, "settings.json.corrupt"))).toBe(true);
    expect(await isMarked()).toBe(true);
  });

  it("완료 표시가 있으면 다시 이전하지 않음", async () => {
    writeSettings({ colorTheme: "catppuccin", libraryPaths: ["Q:\\Games"] });
    await importLegacySettings(dir);

    writeSettings({ colorTheme: "cyberpunk", libraryPaths: ["Q:\\Other"] });
    await importLegacySettings(dir);

    expect(await getColorTheme()).toBe("catppuccin");
    expect(await getLibraryPaths()).toEqual(["Q:\\Games"]);
    expect(
      JSON.parse(readFileSync(join(dir, "settings.json"), "utf-8")).colorTheme,
    ).toBe("cyberpunk");
  });

  it("완료 표시 없이 재실행해도 중복 없이 완료", async () => {
    writeSettings({
      colorTheme: "catppuccin",
      libraryPaths: ["Q:\\Games", "Q:\\Lib"],
      offlineLibraryPaths: ["Q:\\Lib"],
    });
    await importLegacySettings(dir);

    // 이전 도중 죽은 상황 재현: 완료 표시만 지우고 원본을 되돌린다
    await db("settings").where({ key: "settingsImportedAt" }).delete();
    renameSync(join(dir, "settings.json.bak"), join(dir, "settings.json"));

    await expect(importLegacySettings(dir)).resolves.toBeUndefined();

    expect(await getLibraryPaths()).toEqual(["Q:\\Games", "Q:\\Lib"]);
    expect(await getOfflineLibraryPaths()).toEqual(["Q:\\Lib"]);
    expect(await getColorTheme()).toBe("catppuccin");
    expect(await isMarked()).toBe(true);
  });

  it("UTF-8 BOM이 붙은 파일도 정상 이전", async () => {
    writeSettings("\uFEFF" + JSON.stringify({ libraryPaths: ["Q:\\Games"] }));

    await importLegacySettings(dir);

    expect(await getLibraryPaths()).toEqual(["Q:\\Games"]);
    expect(existsSync(join(dir, "settings.json.bak"))).toBe(true);
  });

  it("settings.json이 없으면 완료 표시만 남김", async () => {
    await importLegacySettings(dir);

    expect(await isMarked()).toBe(true);
    expect(await getLibraryPaths()).toEqual([]);
  });
});
