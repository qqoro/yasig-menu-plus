import type { Knex } from "knex";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, migrateToLatest } from "./test-utils.js";

let db: Knex;

beforeEach(async () => {
  db = await createTestDb("20260310000000");
});

afterEach(async () => {
  await db.destroy();
});

async function insertOldGame(path: string, values: Record<string, unknown>) {
  // 구버전 컬럼은 현재 테이블 타입에 없다
  const row: Record<string, unknown> = {
    path,
    title: path,
    originalTitle: path,
    source: "/games",
    createdAt: "2026-01-01 00:00:00",
    ...values,
  };
  await db("games").insert(row as never);
}

describe("user_game_data 생성 마이그레이션", () => {
  it("같은 작품이 여러 개면 기록을 한 행으로 합치고 끝까지 적용", async () => {
    const work = { provider: "dlsite", externalId: "RJ01234567" };
    await insertOldGame("/games/a", {
      ...work,
      rating: 3,
      totalPlayTime: 100,
      isFavorite: true,
      lastPlayedAt: 1000,
      createdAt: "2026-01-02 00:00:00",
    });
    await insertOldGame("/games/b", {
      ...work,
      rating: 5,
      totalPlayTime: 50,
      isClear: true,
      lastPlayedAt: 2000,
    });
    await db("playSessions").insert([
      { gamePath: "/games/a", startedAt: 900, durationSeconds: 100 },
      { gamePath: "/games/b", startedAt: 1900, durationSeconds: 50 },
    ]);

    await migrateToLatest(db);

    const rows = await db("userGameData").select("*");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalKey: "dlsite:RJ01234567",
      rating: 5,
      totalPlayTime: 150,
      isFavorite: 1,
      isClear: 1,
      lastPlayedAt: 2000,
      createdAt: "2026-01-01 00:00:00",
    });
    const sessions = await db("playSessions").select("userGameDataId");
    expect(sessions.map((s) => s.userGameDataId)).toEqual([
      rows[0].id,
      rows[0].id,
    ]);
    expect(await db.schema.hasTable("library_paths")).toBe(true);
  });

  it("작품 코드가 없는 게임은 합치지 않음", async () => {
    await insertOldGame("/games/a", { totalPlayTime: 100 });
    await insertOldGame("/games/b", { totalPlayTime: 50 });
    await insertOldGame("/games/c", {
      provider: "dlsite",
      externalId: "",
      totalPlayTime: 10,
    });

    await migrateToLatest(db);

    const rows = await db("userGameData").orderBy("totalPlayTime");
    expect(rows.map((r) => [r.externalKey, r.totalPlayTime])).toEqual([
      [null, 10],
      [null, 50],
      [null, 100],
    ]);
  });
});
