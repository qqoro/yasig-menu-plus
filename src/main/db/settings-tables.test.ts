import type { Knex } from "knex";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, truncateAll } from "./test-utils.js";

/**
 * settings / library_paths 테이블 제약 검증
 * 실행: pnpm test src/main/db/settings-tables.test.ts
 */

let db: Knex;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.destroy();
});

describe("settings 테이블", () => {
  it("settings.value는 올바른 JSON만 허용", async () => {
    await expect(
      db("settings").insert({ key: "a", value: "not json" }),
    ).rejects.toThrow();
    await db("settings").insert({ key: "b", value: JSON.stringify("x") });
    expect(await db("settings").count({ c: "*" }).first()).toEqual({ c: 1 });
  });
});

describe("library_paths 테이블", () => {
  it("library_paths.path는 대소문자 무시 PK", async () => {
    await db("library_paths").insert({ path: "D:\\Games" });
    await expect(
      db("library_paths").insert({ path: "d:\\games" }),
    ).rejects.toThrow();
    expect(
      await db("library_paths").where({ path: "d:\\GAMES" }).first(),
    ).toBeTruthy();
  });

  it("library_paths 기본값은 disabled=0, offline=0, 스캔 기록 null", async () => {
    await db("library_paths").insert({ path: "E:\\Lib" });
    expect(await db("library_paths").first()).toMatchObject({
      disabled: 0,
      offline: 0,
      lastScannedAt: null,
      lastGameCount: null,
    });
  });
});

describe("truncateAll", () => {
  it("truncateAll은 두 테이블도 비움", async () => {
    await db("settings").insert({ key: "k", value: "1" });
    await db("library_paths").insert({ path: "E:\\Lib" });
    await truncateAll(db);
    expect(await db("settings").count({ c: "*" }).first()).toEqual({ c: 0 });
    expect(await db("library_paths").count({ c: "*" }).first()).toEqual({
      c: 0,
    });
  });
});
