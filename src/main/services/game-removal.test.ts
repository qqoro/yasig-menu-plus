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
import {
  createTestDb,
  seedGame,
  seedGameCategory,
  seedGameImage,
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

vi.mock("../utils/downloader.js", () => ({
  deleteImage: vi.fn(),
}));

const dbRef: { current: Knex | null } = { current: null };
vi.mock("../db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
}));

import { deleteImage } from "../utils/downloader.js";
import { deleteGames } from "./game-removal.js";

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
  vi.clearAllMocks();
});

async function seedFullGame(path: string) {
  await seedGame(db, {
    path,
    fingerprint: `fp-${path}`,
    thumbnail: `thumbnails${path}.jpg`,
  });
  await seedGameMaker(db, path, "가상 서클");
  await seedGameCategory(db, path, "RPG");
  await seedGameTag(db, path, "판타지");
  await seedGameImage(db, path, `thumbnails${path}.jpg`, 0);
  await seedGameImage(db, path, `thumbnails${path}_1.jpg`, 1);
  await seedUserGameData(db, path, { totalPlayTime: 300 });
}

describe("deleteGames", () => {
  it("게임과 관계·이미지 행을 지우고 유저 데이터는 남김", async () => {
    await seedFullGame("/games/a");
    await seedFullGame("/games/b");

    const count = await deleteGames((q) => q.where("path", "/games/a"));

    expect(count).toBe(1);
    expect(await db("games").pluck("path")).toEqual(["/games/b"]);
    for (const table of [
      "gameMakers",
      "gameCategories",
      "gameTags",
      "gameImages",
    ]) {
      expect(await db(table).where("gamePath", "/games/a")).toHaveLength(0);
      expect(await db(table).where("gamePath", "/games/b")).not.toHaveLength(0);
    }
    expect(
      await db("userGameData").where("fingerprint", "fp-/games/a"),
    ).toHaveLength(1);
  });

  it("썸네일과 이미지 파일을 절대 경로로 한 번씩 지움", async () => {
    await seedFullGame("/games/a");

    await deleteGames((q) => q.where("path", "/games/a"));

    const deleted = vi.mocked(deleteImage).mock.calls.map(([p]) => p);
    expect(deleted.sort()).toEqual([
      "/absolute/thumbnails/games/a.jpg",
      "/absolute/thumbnails/games/a_1.jpg",
    ]);
  });

  it("함께 처리할 작업이 실패하면 DB를 되돌리고 파일도 지우지 않음", async () => {
    await seedFullGame("/games/a");

    await expect(
      deleteGames(
        (q) => q.where("path", "/games/a"),
        async () => {
          throw new Error("경로 삭제 실패");
        },
      ),
    ).rejects.toThrow("경로 삭제 실패");

    expect(await db("games").pluck("path")).toEqual(["/games/a"]);
    expect(await db("gameTags").where("gamePath", "/games/a")).toHaveLength(1);
    expect(deleteImage).not.toHaveBeenCalled();
  });

  it("대상이 없어도 함께 처리할 작업은 실행", async () => {
    const also = vi.fn(async () => {});

    const count = await deleteGames((q) => q.where("path", "/none"), also);

    expect(count).toBe(0);
    expect(also).toHaveBeenCalledOnce();
    expect(deleteImage).not.toHaveBeenCalled();
  });
});
