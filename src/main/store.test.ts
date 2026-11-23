import type { Knex } from "knex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./db/test-utils.js";

/**
 * store 모듈 단위 테스트 (DB settings 테이블 기반)
 * 실행: pnpm test src/main/store.test.ts
 *
 * 라이브러리 경로 관련 동작은 services/library-paths.test.ts에서 검증한다.
 */

const dbRef: { current: Knex | null } = { current: null };

vi.mock("./db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
  dbManager: { getKnex: () => dbRef.current! },
}));

vi.mock("./utils/logger.js", () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import {
  addExcludedExecutable,
  getAllSettings,
  getAutoScanOnStartup,
  getExcludedExecutables,
  getMcpSettings,
  getScanDepth,
  getTranslationSettings,
  getViewedHelpCards,
  markHelpCardsViewed,
  removeExcludedExecutable,
  setAutoScanOnStartup,
  setGoogleCollectorIgnoreUntil,
  getGoogleCollectorIgnoreUntil,
  setSetting,
  setTranslationSettings,
  updateSettings,
} from "./store.js";

let db: Knex;

beforeEach(async () => {
  db = await createTestDb();
  dbRef.current = db;
});

afterEach(async () => {
  await db.destroy();
});

describe("조회·저장", () => {
  it("행이 없으면 기본값", async () => {
    expect(await getScanDepth()).toBe(5);
    expect(await getAutoScanOnStartup()).toBe(false);
    expect(await getMcpSettings()).toEqual({ enabled: false, port: 38210 });
  });

  it("저장 후 조회", async () => {
    await setAutoScanOnStartup(true);
    expect(await getAutoScanOnStartup()).toBe(true);
  });

  it("undefined를 저장하면 행이 지워지고 기본값으로 돌아감", async () => {
    await setGoogleCollectorIgnoreUntil("2026-11-23T00:00:00.000Z");
    expect(await getGoogleCollectorIgnoreUntil()).toBe(
      "2026-11-23T00:00:00.000Z",
    );
    await setGoogleCollectorIgnoreUntil(undefined);
    expect(await getGoogleCollectorIgnoreUntil()).toBeUndefined();
    expect(
      await db("settings").where({ key: "googleCollectorIgnoreUntil" }).first(),
    ).toBeUndefined();
  });

  it("getAllSettings는 저장값과 기본값을 합침", async () => {
    await setSetting("colorTheme", "catppuccin");
    const all = await getAllSettings();
    expect(all.colorTheme).toBe("catppuccin");
    expect(all.scanDepth).toBe(5);
  });

  it("getAllSettings는 StoreSchema 밖의 키를 포함하지 않음", async () => {
    await db("settings").insert({ key: "settingsImportedAt", value: '"x"' });
    const all = await getAllSettings();
    expect(all).not.toHaveProperty("settingsImportedAt");
    expect(all).not.toHaveProperty("libraryPaths");
  });
});

describe("updateSettings", () => {
  it("updateSettings는 중첩 객체를 deep merge", async () => {
    await setTranslationSettings({
      showTranslated: false,
      autoTranslate: true,
    });
    await updateSettings({
      translationSettings: { autoTranslate: false } as any,
    });
    expect(await getTranslationSettings()).toMatchObject({
      showTranslated: false,
      autoTranslate: false,
    });
  });

  it("경로 키는 updateSettings에서 무시", async () => {
    await updateSettings({ libraryPaths: ["Q:\\Games"] } as any);
    expect(
      await db("settings").where({ key: "libraryPaths" }).first(),
    ).toBeUndefined();
  });
});

describe("DB 에러", () => {
  it("DB 에러 시 기본값 반환", async () => {
    await db.schema.dropTable("settings");
    await expect(getMcpSettings()).resolves.toEqual({
      enabled: false,
      port: 38210,
    });
    await expect(getAllSettings()).resolves.toMatchObject({ scanDepth: 5 });
  });
});

describe("목록형 설정", () => {
  it("addExcludedExecutable / removeExcludedExecutable", async () => {
    await addExcludedExecutable("Tool.exe");
    await addExcludedExecutable("tool.exe");
    const afterAdd = await getExcludedExecutables();
    expect(afterAdd.filter((e) => e.toLowerCase() === "tool.exe")).toEqual([
      "Tool.exe",
    ]);

    await removeExcludedExecutable("TOOL.EXE");
    expect(await getExcludedExecutables()).not.toContain("Tool.exe");
  });

  it("markHelpCardsViewed는 중복 없이 누적", async () => {
    await markHelpCardsViewed(["a"]);
    await markHelpCardsViewed(["a", "b"]);
    expect(await getViewedHelpCards()).toEqual(["a", "b"]);
  });
});

describe("동시 updateSettings", () => {
  it("같은 중첩 키를 동시에 바꿔도 두 변경이 모두 남는다", async () => {
    await setTranslationSettings({
      showTranslated: true,
      autoTranslate: false,
    });

    await Promise.all([
      updateSettings({ translationSettings: { autoTranslate: true } as any }),
      updateSettings({ translationSettings: { showTranslated: false } as any }),
    ]);

    expect(await getTranslationSettings()).toMatchObject({
      showTranslated: false,
      autoTranslate: true,
    });
  });
});
