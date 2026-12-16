import type { Knex } from "knex";
import { tmpdir } from "os";
import { join } from "path";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createTestDb,
  seedGame,
  seedGameCategory,
  seedGameMaker,
  seedGameTag,
  seedUserGameData,
  truncateAll,
} from "../db/test-utils.js";

vi.mock("electron", () => ({
  app: { getPath: () => "/mock/userData", isPackaged: false },
}));

vi.mock("../utils/image-path.js", () => ({
  toAbsolutePath: (p: string | null) => (p ? `/absolute/${p}` : null),
}));

const dbRef: { current: Knex | null } = { current: null };
vi.mock("../db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
}));

import { countGames, loadGameDetail, loadGameItems } from "./game-items.js";
import { addLibraryPath, toggleLibraryPathOffline } from "./library-paths.js";

let db: Knex;

beforeAll(async () => {
  db = await createTestDb();
  dbRef.current = db;
});

afterAll(async () => {
  await db.destroy();
});

beforeEach(async () => {
  await truncateAll(db);
});

describe("loadGameItems — 날짜 필드", () => {
  it("DEFAULT CURRENT_TIMESTAMP 문자열(UTC)을 같은 순간으로 해석", async () => {
    await seedGame(db, { path: "/games/a" });
    await db.raw("UPDATE games SET created_at = ? WHERE path = ?", [
      "2024-05-31 23:30:00",
      "/games/a",
    ]);

    const [item] = await loadGameItems();

    expect(item.createdAt?.toISOString()).toBe("2024-05-31T23:30:00.000Z");
  });

  it("epoch ms 정수는 그대로 Date로, 값이 없으면 null", async () => {
    const ms = Date.UTC(2024, 5, 1, 12, 0);
    await seedGame(db, {
      path: "/games/a",
      fingerprint: "fp-a",
      publishDate: ms,
    });
    await seedUserGameData(db, "/games/a", { lastPlayedAt: ms });

    const [item] = await loadGameItems();

    expect(item.publishDate?.getTime()).toBe(ms);
    expect(item.lastPlayedAt?.getTime()).toBe(ms);
    expect(item.updatedAt).toBeNull();
  });
});

describe("loadGameItems — 조합", () => {
  it("관계·유저 데이터·썸네일 경로를 채움", async () => {
    await seedGame(db, {
      path: "/games/a",
      fingerprint: "fp-a",
      thumbnail: "thumbnails/a.jpg",
    });
    await seedGameMaker(db, "/games/a", "가상 서클");
    await seedGameCategory(db, "/games/a", "RPG");
    await seedGameTag(db, "/games/a", "판타지");
    await seedUserGameData(db, "/games/a", {
      isFavorite: true,
      rating: 4,
      totalPlayTime: 120,
    });

    const [item] = await loadGameItems();

    expect(item).toMatchObject({
      thumbnail: "/absolute/thumbnails/a.jpg",
      makers: ["가상 서클"],
      categories: ["RPG"],
      tags: ["판타지"],
      isFavorite: true,
      isClear: false,
      rating: 4,
      totalPlayTime: 120,
    });
  });

  it("유저 데이터가 없으면 불리언은 false", async () => {
    await seedGame(db, { path: "/games/a" });

    const [item] = await loadGameItems();

    expect(item.isFavorite).toBe(false);
    expect(item.isClear).toBe(false);
    expect(item.isHidden).toBe(false);
    expect(item.hasExecutable).toBe(true);
  });

  it("scope의 조건·정렬·페이지가 목록과 개수에 적용", async () => {
    await seedGame(db, { path: "/games/a", title: "A", source: "/lib1" });
    await seedGame(db, { path: "/games/b", title: "B", source: "/lib1" });
    await seedGame(db, { path: "/games/c", title: "C", source: "/lib2" });
    const inLib1 = (q: Knex.QueryBuilder) => q.where("games.source", "/lib1");

    const items = await loadGameItems((q) =>
      inLib1(q).orderBy("games.title", "desc").limit(1),
    );

    expect(items.map((g) => g.title)).toEqual(["B"]);
    expect(await countGames(inLib1)).toBe(2);
    expect(await countGames()).toBe(3);
  });

  it("결과가 없으면 빈 배열", async () => {
    expect(await loadGameItems()).toEqual([]);
  });
});

describe("loadGameItems — 오프라인 표시", () => {
  it("오프라인 지정 경로가 연결되지 않았으면 그 라이브러리 게임만 isOffline", async () => {
    const missing = join(tmpdir(), `yasig-missing-${Date.now()}`);
    await addLibraryPath(missing);
    await toggleLibraryPathOffline(missing);
    await seedGame(db, { path: join(missing, "a"), source: missing });
    await seedGame(db, { path: "/games/b", source: "/lib" });

    const items = await loadGameItems((q) => q.orderBy("games.path"));
    const byPath = new Map(items.map((g) => [g.path, g.isOffline]));

    expect(byPath.get(join(missing, "a"))).toBe(true);
    expect(byPath.get("/games/b")).toBe(false);
  });
});

describe("loadGameDetail", () => {
  it("GameItem에 메모를 붙여 반환", async () => {
    await seedGame(db, { path: "/games/a", memo: "메모 내용" });
    await seedGameTag(db, "/games/a", "판타지");

    const detail = await loadGameDetail("/games/a");

    expect(detail).toMatchObject({
      path: "/games/a",
      memo: "메모 내용",
      tags: ["판타지"],
    });
  });

  it("없는 게임은 null", async () => {
    expect(await loadGameDetail("/games/none")).toBeNull();
  });
});
