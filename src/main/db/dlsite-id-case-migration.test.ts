import type { Knex } from "knex";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { up } from "./migrations/20261215000000_normalize_dlsite_id_case.js";
import { createTestDb, seedGame, seedUserGameData } from "./test-utils.js";

let db: Knex;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.destroy();
});

describe("DLsite ID 대문자 정규화 마이그레이션", () => {
  it("소문자 DLsite ID를 대문자로 바꾸고 재수집 대상으로 되돌림", async () => {
    await seedGame(db, {
      path: "/games/a",
      provider: "dlsite",
      externalId: "rj01234567",
      isLoadedInfo: true,
    });
    await seedGame(db, {
      path: "/games/b",
      provider: "dlsite",
      externalId: "RJ07654321",
      isLoadedInfo: true,
    });

    await up(db);

    expect(await db("games").where("path", "/games/a").first()).toMatchObject({
      externalId: "RJ01234567",
      isLoadedInfo: 0,
    });
    expect(await db("games").where("path", "/games/b").first()).toMatchObject({
      externalId: "RJ07654321",
      isLoadedInfo: 1,
    });
  });

  it("다른 provider의 ID는 건드리지 않음", async () => {
    await seedGame(db, {
      path: "/games/fanza",
      provider: "fanza",
      externalId: "d_216826",
      isLoadedInfo: true,
    });

    await up(db);

    expect(
      await db("games").where("path", "/games/fanza").first(),
    ).toMatchObject({ externalId: "d_216826", isLoadedInfo: 1 });
  });

  it("user_game_data의 external_key도 대문자로 맞추되 충돌하면 건너뜀", async () => {
    await seedGame(db, { path: "/games/a", fingerprint: "fa" });
    await seedGame(db, { path: "/games/b", fingerprint: "fb" });
    await seedGame(db, { path: "/games/c", fingerprint: "fc" });
    await seedUserGameData(db, "/games/a", {
      externalKey: "dlsite:rj01111111",
    });
    await seedUserGameData(db, "/games/b", {
      externalKey: "dlsite:rj02222222",
    });
    await seedUserGameData(db, "/games/c", {
      externalKey: "dlsite:RJ02222222",
    });

    await up(db);

    const rows = await db("userGameData").orderBy("id").select("externalKey");
    expect(rows.map((r) => r.externalKey)).toEqual([
      "dlsite:RJ01111111",
      "dlsite:rj02222222",
      "dlsite:RJ02222222",
    ]);
  });
});
