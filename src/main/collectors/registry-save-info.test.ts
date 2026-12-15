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
  seedGameImage,
  seedGameTag,
  truncateAll,
} from "../db/test-utils.js";
import type { CollectorResult } from "./registry.js";

let testDb: Knex;

const harness = vi.hoisted(() => ({
  downloadImage: vi.fn(),
  deleteImage: vi.fn(),
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/tmp/test-user-data" },
}));

vi.mock("../db/db-manager.js", () => ({
  get db() {
    return testDb;
  },
}));

vi.mock("../utils/downloader.js", () => ({
  downloadImage: harness.downloadImage,
  deleteImage: harness.deleteImage,
}));

vi.mock("../utils/image-path.js", () => ({
  toAbsolutePath: (p: string | null) => (p ? `/thumbs/${p}` : null),
}));

vi.mock("../services/user-game-data.js", () => ({
  updateUserGameDataExternalKey: vi.fn(),
}));

vi.mock("../store.js", () => ({
  getEnableGoogleCollector: async () => true,
}));

vi.mock("../utils/logger.js", () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

const GAME = "/games/sample";

function emptyResult(
  overrides: Partial<CollectorResult> = {},
): CollectorResult {
  return {
    title: null,
    thumbnailUrl: null,
    images: [],
    publishDate: null,
    rating: null,
    reviewCount: null,
    downloadCount: null,
    makers: [],
    categories: [],
    tags: [],
    externalId: "RJ000001",
    provider: "dlsite",
    ...overrides,
  };
}

async function imagePaths(): Promise<string[]> {
  const rows = await testDb("gameImages")
    .where({ gamePath: GAME })
    .orderBy("sortOrder");
  return rows.map((r: { path: string }) => r.path);
}

function deletedPaths(): string[] {
  return harness.deleteImage.mock.calls.map((c) => c[0] as string);
}

describe("saveInfo", () => {
  let saveInfo: (typeof import("./registry.js"))["saveInfo"];

  beforeAll(async () => {
    testDb = await createTestDb();
    ({ saveInfo } = await import("./registry.js"));
  });

  afterAll(async () => {
    await testDb.destroy();
  });

  beforeEach(async () => {
    await truncateAll(testDb);
    harness.downloadImage.mockReset();
    harness.deleteImage.mockReset();
    harness.downloadImage.mockImplementation(
      async (url: string, _path: string, index: number) => {
        if (url.includes("broken")) throw new Error("download failed");
        return `img_${index}.webp`;
      },
    );

    await seedGame(testDb, {
      path: GAME,
      title: "기존 제목",
      thumbnail: "img_0.webp",
      isLoadedInfo: 1,
    });
    await seedGameImage(testDb, GAME, "img_0.webp", 0);
    await seedGameImage(testDb, GAME, "img_1.webp", 1);
    await seedGameImage(testDb, GAME, "img_2.webp", 2);
    await seedGameTag(testDb, GAME, "기존 태그");
  });

  it("판매 페이지가 사라져 빈 결과가 오면 기존 정보와 이미지를 모두 유지한다", async () => {
    await saveInfo(GAME, emptyResult());

    const game = await testDb("games").where({ path: GAME }).first();
    expect(game?.title).toBe("기존 제목");
    expect(game?.thumbnail).toBe("img_0.webp");
    expect(await imagePaths()).toEqual([
      "img_0.webp",
      "img_1.webp",
      "img_2.webp",
    ]);
    expect(await testDb("gameTags").where({ gamePath: GAME })).toHaveLength(1);
    expect(harness.deleteImage).not.toHaveBeenCalled();
  });

  it("이미지 다운로드가 전부 실패하면 기존 썸네일과 이미지를 유지한다", async () => {
    await saveInfo(
      GAME,
      emptyResult({
        thumbnailUrl: "https://example.com/broken-main.jpg",
        images: ["https://example.com/broken-sample.jpg"],
      }),
    );

    const game = await testDb("games").where({ path: GAME }).first();
    expect(game?.thumbnail).toBe("img_0.webp");
    expect(await imagePaths()).toEqual([
      "img_0.webp",
      "img_1.webp",
      "img_2.webp",
    ]);
    expect(harness.deleteImage).not.toHaveBeenCalled();
  });

  it("썸네일만 실패하면 기존 썸네일은 남기고 추가 이미지만 교체한다", async () => {
    await saveInfo(
      GAME,
      emptyResult({
        thumbnailUrl: "https://example.com/broken-main.jpg",
        images: ["https://example.com/sample1.jpg"],
      }),
    );

    // 추가 이미지는 썸네일 자리(0번)를 덮어쓰지 않는다
    expect(harness.downloadImage).toHaveBeenCalledWith(
      "https://example.com/sample1.jpg",
      GAME,
      1,
    );
    const game = await testDb("games").where({ path: GAME }).first();
    expect(game?.thumbnail).toBe("img_0.webp");
    expect(await imagePaths()).toEqual(["img_0.webp", "img_1.webp"]);
    expect(deletedPaths()).toEqual(["/thumbs/img_2.webp"]);
  });

  it("정상 수집이면 새 이미지로 교체하고 새 목록에 없는 옛 파일만 지운다", async () => {
    await saveInfo(
      GAME,
      emptyResult({
        title: "새 제목",
        thumbnailUrl: "https://example.com/main.jpg",
        images: ["https://example.com/main.jpg", "https://example.com/s1.jpg"],
      }),
    );

    const game = await testDb("games").where({ path: GAME }).first();
    expect(game?.title).toBe("새 제목");
    expect(game?.thumbnail).toBe("img_0.webp");
    expect(await imagePaths()).toEqual(["img_0.webp", "img_1.webp"]);
    // 같은 이름으로 덮어쓴 새 파일은 지우지 않는다
    expect(deletedPaths()).toEqual(["/thumbs/img_2.webp"]);
  });

  it("썸네일이 없던 게임은 첫 수집에서 썸네일과 이미지를 저장한다", async () => {
    await truncateAll(testDb);
    await seedGame(testDb, { path: GAME, thumbnail: null });

    await saveInfo(
      GAME,
      emptyResult({ thumbnailUrl: "https://example.com/main.jpg" }),
    );

    const game = await testDb("games").where({ path: GAME }).first();
    expect(game?.thumbnail).toBe("img_0.webp");
    expect(game?.isLoadedInfo).toBeTruthy();
    expect(await imagePaths()).toEqual(["img_0.webp"]);
  });

  describe("제목이 바뀔 때 번역 제목", () => {
    const translated = {
      translatedTitle: "폴더명 번역",
      translatedAt: new Date("2026-01-01T00:00:00Z"),
    };

    async function seedTranslated(source: string) {
      await truncateAll(testDb);
      await seedGame(testDb, {
        path: GAME,
        title: "game-folder",
        translationSource: source,
        ...translated,
      });
    }

    it("자동 번역이면 비워서 새 제목으로 다시 번역되게 한다", async () => {
      await seedTranslated("google");

      await saveInfo(GAME, emptyResult({ title: "정식 제목" }));

      const game = await testDb("games").where({ path: GAME }).first();
      expect(game?.title).toBe("정식 제목");
      expect(game?.translatedTitle).toBeNull();
      expect(game?.translationSource).toBeNull();
      expect(game?.translatedAt).toBeNull();
    });

    it("수동 번역은 유지한다", async () => {
      await seedTranslated("manual");

      await saveInfo(GAME, emptyResult({ title: "정식 제목" }));

      const game = await testDb("games").where({ path: GAME }).first();
      expect(game?.translatedTitle).toBe("폴더명 번역");
      expect(game?.translationSource).toBe("manual");
    });

    it.each([
      { label: "제목이 같으면", title: "game-folder" },
      { label: "제목을 못 받으면", title: null },
    ])("$label 자동 번역도 유지한다", async ({ title }) => {
      await seedTranslated("google");

      await saveInfo(GAME, emptyResult({ title }));

      const game = await testDb("games").where({ path: GAME }).first();
      expect(game?.translatedTitle).toBe("폴더명 번역");
      expect(game?.translationSource).toBe("google");
    });
  });
});
