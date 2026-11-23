import type { Knex } from "knex";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createTestDb, truncateAll } from "../db/test-utils.js";

/**
 * 라이브러리 경로 모듈 테스트
 * 실행: pnpm test src/main/services/library-paths.test.ts
 *
 * 실제 normalizePath를 사용한다. 존재하지 않는 드라이브(Q:)의 경로는
 * realpath가 실패해 resolve 결과로 떨어지므로 결과가 결정적이다.
 */

const dbRef: { current: Knex | null } = { current: null };

vi.mock("../db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
  dbManager: { getKnex: () => dbRef.current! },
}));

import {
  addLibraryPath,
  getAllLibraryScanHistory,
  getDisabledLibraryPaths,
  getLibraryPaths,
  getLibraryScanHistory,
  getOfflineLibraryPaths,
  listLibraryPaths,
  removeLibraryPath,
  setAllLibraryPathsDisabled,
  toggleLibraryPathDisabled,
  toggleLibraryPathOffline,
  updateLibraryScanHistory,
} from "./library-paths.js";

beforeAll(async () => {
  dbRef.current = await createTestDb();
});

afterAll(async () => {
  await dbRef.current!.destroy();
});

beforeEach(async () => {
  await truncateAll(dbRef.current!);
});

describe("목록", () => {
  it("추가 순서대로 목록 반환", async () => {
    await addLibraryPath("Q:\\C");
    await addLibraryPath("Q:\\A");
    await addLibraryPath("Q:\\B");
    expect(await getLibraryPaths()).toEqual(["Q:\\C", "Q:\\A", "Q:\\B"]);
  });

  it("대소문자만 다른 경로는 중복 추가되지 않음", async () => {
    await addLibraryPath("Q:\\Games");
    await addLibraryPath("q:\\games");
    expect(await getLibraryPaths()).toEqual(["Q:\\Games"]);
  });
});

describe("토글", () => {
  it("토글은 표기가 달라도 같은 행에 적용", async () => {
    await addLibraryPath("Q:\\Games");
    expect(await toggleLibraryPathOffline("q:\\games\\")).toBe(true);
    expect(await getOfflineLibraryPaths()).toEqual(["Q:\\Games"]);
    expect(await toggleLibraryPathOffline("Q:\\Games")).toBe(false);
    expect(await getOfflineLibraryPaths()).toEqual([]);

    expect(await toggleLibraryPathDisabled("q:\\GAMES")).toBe(true);
    expect(await getDisabledLibraryPaths()).toEqual(["Q:\\Games"]);
  });

  it("미등록 경로 토글은 에러", async () => {
    await expect(toggleLibraryPathOffline("Q:\\None")).rejects.toThrow(
      "등록되지 않은 라이브러리 경로",
    );
    await expect(toggleLibraryPathDisabled("Q:\\None")).rejects.toThrow(
      "등록되지 않은 라이브러리 경로",
    );
  });

  it("setAllLibraryPathsDisabled(false)는 전부 비활성, true는 전부 활성", async () => {
    await addLibraryPath("Q:\\A");
    await addLibraryPath("Q:\\B");

    expect(await setAllLibraryPathsDisabled(false)).toEqual(["Q:\\A", "Q:\\B"]);
    expect(await getDisabledLibraryPaths()).toEqual(["Q:\\A", "Q:\\B"]);

    expect(await setAllLibraryPathsDisabled(true)).toEqual([]);
    expect(await getDisabledLibraryPaths()).toEqual([]);
  });
});

describe("삭제", () => {
  it("삭제 후 재추가 시 이전 상태가 남지 않음", async () => {
    await addLibraryPath("Q:\\Games");
    await toggleLibraryPathDisabled("Q:\\Games");
    await toggleLibraryPathOffline("Q:\\Games");
    await updateLibraryScanHistory("Q:\\Games", 3);
    await removeLibraryPath("Q:\\Games");
    await addLibraryPath("Q:\\Games");
    expect((await listLibraryPaths())[0]).toEqual({
      path: "Q:\\Games",
      disabled: false,
      offline: false,
      lastScannedAt: null,
      lastGameCount: null,
    });
  });
});

describe("스캔 기록", () => {
  it("스캔 기록 갱신·조회", async () => {
    await addLibraryPath("Q:\\Games");
    await updateLibraryScanHistory("Q:\\Games", 5);

    const history = await getLibraryScanHistory("q:\\games");
    expect(history?.lastGameCount).toBe(5);
    expect(new Date(history!.lastScannedAt).toISOString()).toBe(
      history!.lastScannedAt,
    );
    expect(await getAllLibraryScanHistory()).toEqual({ "Q:\\Games": history });
  });

  it("스캔 기록이 없는 경로는 undefined, 전체 조회에서 제외", async () => {
    await addLibraryPath("Q:\\Games");
    expect(await getLibraryScanHistory("Q:\\Games")).toBeUndefined();
    expect(await getAllLibraryScanHistory()).toEqual({});
  });

  it("미등록 경로 스캔 기록 갱신은 무시", async () => {
    await expect(
      updateLibraryScanHistory("Q:\\None", 1),
    ).resolves.toBeUndefined();
    expect(await getAllLibraryScanHistory()).toEqual({});
    expect(await getLibraryPaths()).toEqual([]);
  });
});

describe("동시 토글", () => {
  it("같은 경로를 동시에 두 번 토글하면 원래 상태로 돌아온다", async () => {
    await addLibraryPath("Q:\\Games");

    const results = await Promise.all([
      toggleLibraryPathDisabled("Q:\\Games"),
      toggleLibraryPathDisabled("Q:\\Games"),
    ]);

    expect([...results].sort()).toEqual([false, true]);
    expect(await getDisabledLibraryPaths()).toEqual([]);
  });
});
