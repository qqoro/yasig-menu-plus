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
  truncateAll,
  seedGame,
  seedUserGameData,
  seedGameMaker,
  seedGameCategory,
  seedGameTag,
} from "../db/test-utils.js";

/**
 * searchGames / getAutocompleteSuggestionsHandler / getRandomGameHandler 테스트
 * 실행: pnpm test -- src/main/handlers/home-search.test.ts
 */

// ========== 모듈 모킹 ==========

// electron 모듈 모킹
vi.mock("electron", () => ({
  app: { getPath: () => "/mock/userData", isPackaged: false },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
  shell: { openPath: vi.fn(), showItemInFolder: vi.fn(), trashItem: vi.fn() },
}));

// toAbsolutePath를 패스스루로 모킹
vi.mock("../utils/image-path.js", () => ({
  toAbsolutePath: (p: string | null) => (p ? `/absolute/${p}` : null),
  toRelativePath: (p: string | null) => p,
}));

// validator 모킹
vi.mock("../utils/validator.js", () => ({
  validatePath: vi.fn(),
  validateDirectoryPath: vi.fn(),
  validateSearchQuery: vi.fn(),
  validateUrl: vi.fn(),
}));

// store 모킹
vi.mock("../store.js", () => ({
  getTranslationSettings: () => ({
    titleDisplayPriority: ["translated", "collected", "original"],
  }),
  getExcludedExecutables: () => [],
  getScanDepth: () => 5,
  DEFAULT_TITLE_DISPLAY_PRIORITY: ["translated", "collected", "original"],
  addExcludedExecutable: vi.fn(),
  removeExcludedExecutable: vi.fn(),
  getLastRefreshedAt: vi.fn(),
  setLastRefreshedAt: vi.fn(),
}));

// worker/서비스/유틸 모킹
vi.mock("../workers/run-scan-worker.js", () => ({
  runScanWorker: vi.fn(),
}));
vi.mock("../services/ProcessMonitor.js", () => ({
  processMonitor: { isExeFile: vi.fn(), startSession: vi.fn() },
}));
vi.mock("../lib/fingerprint.js", () => ({
  computeFingerprint: vi.fn(() => "mock-fp"),
}));
vi.mock("../utils/downloader.js", () => ({
  deleteImage: vi.fn(),
}));

// fs/promises 모킹 — 프로덕션 코드가 fs/promises를 사용
vi.mock("fs/promises", async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return {
    ...actual,
    access: vi.fn(() => Promise.resolve()),
  };
});

// db-manager 모킹: testDb를 동적 참조
const dbRef: { current: Knex | null } = { current: null };
vi.mock("../db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
  dbManager: {
    getKnex: () => dbRef.current!,
  },
}));

// 모킹 후 import (vi.mock 호이스팅)
import {
  getAutocompleteSuggestionsHandler,
  getRandomGameHandler,
  searchGames,
  searchGamesHandler,
} from "./home-search.js";
import { FIELD_DEFS, suggestFieldNames } from "../lib/search-query/index.js";
import { DATE_EXPRS, FLAG_SQL, NUMBER_EXPRS } from "./home-search-compile.js";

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

// ========== 헬퍼 ==========

/** 랜덤 게임 / 검색 페이로드 기본값 생성 */
function makeSearchPayload(overrides: Record<string, any> = {}): any {
  const defaults = {
    sourcePaths: ["/library/path"],
    searchQuery: {
      query: "",
      filters: {
        showHidden: false,
        showFavorites: false,
        showNotFavorites: false,
        showCleared: false,
        showNotCleared: false,
        showCompressed: false,
        showNotCompressed: false,
        showWithExternalId: false,
        showWithoutExternalId: false,
      },
      sortBy: "title",
      sortOrder: "asc",
      offset: 0,
      limit: 20,
    },
  };

  // searchQuery 내부 오버라이드 지원
  if (overrides.searchQuery) {
    defaults.searchQuery = {
      ...defaults.searchQuery,
      ...overrides.searchQuery,
      filters: {
        ...defaults.searchQuery.filters,
        ...overrides.searchQuery.filters,
      },
    };
    delete overrides.searchQuery;
  }

  return { ...defaults, ...overrides };
}

// ============================================
// getAutocompleteSuggestionsHandler — 자동완성 제안
// ============================================
describe("getAutocompleteSuggestionsHandler", () => {
  describe("prefix 없는 경우 (필드 이름 제안)", () => {
    it("빈 쿼리이면 모든 필드 이름을 반환해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "",
        query: "",
      });

      expect(result.suggestions).toEqual(suggestFieldNames(""));
      expect(result.suggestions).toHaveLength(34);
    });

    it("부분 입력 시 매칭되는 필드 이름을 반환해야 한다 (do → download:)", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "",
        query: "do",
      });

      expect(result.suggestions).toEqual(["download:"]);
    });

    it("매칭되는 필드가 없으면 빈 배열을 반환해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "",
        query: "xyz",
      });

      expect(result.suggestions).toEqual([]);
    });
  });

  describe("prefix: flag / 기타 필드", () => {
    it("is:f → fav", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "is",
        query: "f",
      });

      expect(result.suggestions).toEqual(["fav"]);
    });

    it("한글 필드 상태: 빈 쿼리는 플래그 14개를 반환해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "상태",
        query: "",
      });

      expect(result.suggestions).toHaveLength(14);
    });

    it("값 제안이 없는 필드는 빈 배열을 반환해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "download",
        query: "1",
      });

      expect(result.suggestions).toEqual([]);
    });
  });

  describe("prefix: tag — 태그 자동완성", () => {
    it("DB에 있는 태그를 LIKE 검색하여 반환해야 한다", async () => {
      // 게임 및 태그 시드
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameTag(db, "/games/game1", "RPG");
      await seedGameTag(db, "/games/game1", "Fantasy");
      await seedGameTag(db, "/games/game1", "Action");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "tag",
        query: "R",
      });

      expect(result.suggestions).toContain("RPG");
      expect(result.suggestions).not.toContain("Fantasy");
      expect(result.suggestions).not.toContain("Action");
    });

    it("빈 쿼리이면 모든 태그를 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameTag(db, "/games/game1", "RPG");
      await seedGameTag(db, "/games/game1", "Action");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "tag",
        query: "",
      });

      // 빈 쿼리 "%%" → 모든 태그 반환
      expect(result.suggestions).toContain("RPG");
      expect(result.suggestions).toContain("Action");
    });

    it("한글 prefix 태그:도 동일하게 동작해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameTag(db, "/games/game1", "판타지");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "태그" as any,
        query: "판",
      });

      expect(result.suggestions).toContain("판타지");
    });

    it("앞부분이 일치하는 태그를 중간 일치보다 먼저 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameTag(db, "/games/game1", "ARPG");
      await seedGameTag(db, "/games/game1", "SRPG");
      await seedGameTag(db, "/games/game1", "RPG");
      await seedGameTag(db, "/games/game1", "rpg maker");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "tag",
        query: "rp",
      });

      expect(result.suggestions).toEqual(["RPG", "rpg maker", "ARPG", "SRPG"]);
    });

    it("중간 일치가 많아도 앞부분 일치는 20개 제한에 잘리지 않아야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      for (let i = 0; i < 25; i++) {
        await seedGameTag(
          db,
          "/games/game1",
          `A${String(i).padStart(2, "0")}RPG`,
        );
      }
      await seedGameTag(db, "/games/game1", "RPG");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "tag",
        query: "RPG",
      });

      expect(result.suggestions).toHaveLength(20);
      expect(result.suggestions[0]).toBe("RPG");
    });
  });

  describe("prefix: circle — 서클 자동완성", () => {
    it("DB에 있는 제작사를 LIKE 검색하여 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameMaker(db, "/games/game1", "Studio Alpha");
      await seedGameMaker(db, "/games/game1", "Studio Beta");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "circle",
        query: "Alpha",
      });

      expect(result.suggestions).toContain("Studio Alpha");
      expect(result.suggestions).not.toContain("Studio Beta");
    });

    it("앞부분이 일치하는 제작사를 먼저 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameMaker(db, "/games/game1", "Big Studio");
      await seedGameMaker(db, "/games/game1", "Studio Alpha");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "circle",
        query: "studio",
      });

      expect(result.suggestions).toEqual(["Studio Alpha", "Big Studio"]);
    });
  });

  describe("prefix: category — 카테고리 자동완성", () => {
    it("DB에 있는 카테고리를 LIKE 검색하여 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameCategory(db, "/games/game1", "RPG");
      await seedGameCategory(db, "/games/game1", "Adventure");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "category",
        query: "RPG",
      });

      expect(result.suggestions).toContain("RPG");
      expect(result.suggestions).not.toContain("Adventure");
    });

    it("앞부분이 일치하는 카테고리를 먼저 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
      });
      await seedGameCategory(db, "/games/game1", "Action RPG");
      await seedGameCategory(db, "/games/game1", "RPG");

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "category",
        query: "RPG",
      });

      expect(result.suggestions).toEqual(["RPG", "Action RPG"]);
    });
  });

  describe("prefix: provider — 제공자 자동완성", () => {
    it("고정 제공자 목록에서 startsWith 매칭해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "provider",
        query: "dl",
      });

      expect(result.suggestions).toEqual(["dlsite"]);
    });

    it("빈 쿼리이면 모든 제공자를 반환해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "provider",
        query: "",
      });

      // 빈 쿼리는 startsWith("") → 모든 항목 포함
      expect(result.suggestions).toEqual([
        "dlsite",
        "steam",
        "getchu",
        "fanza",
        "itch",
        "cien",
        "vndb",
      ]);
    });

    it("매칭되는 제공자가 없으면 빈 배열을 반환해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "provider",
        query: "xyz",
      });

      expect(result.suggestions).toEqual([]);
    });
  });

  describe("prefix: id — 외부 ID 자동완성", () => {
    it("DB에 있는 externalId를 LIKE 검색하여 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
        externalId: "RJ123456",
        provider: "dlsite",
      });
      await seedGame(db, {
        path: "/games/game2",
        title: "Game 2",
        source: "/library/path",
        externalId: "RJ789012",
        provider: "dlsite",
      });
      await seedGame(db, {
        path: "/games/game3",
        title: "Game 3",
        source: "/library/path",
        externalId: "12345",
        provider: "steam",
      });

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "id",
        query: "RJ",
      });

      expect(result.suggestions).toContain("RJ123456");
      expect(result.suggestions).toContain("RJ789012");
      expect(result.suggestions).not.toContain("12345");
    });

    it("externalId가 없는 게임은 반환하지 않아야 한다", async () => {
      await seedGame(db, {
        path: "/games/no-id",
        title: "No ID Game",
        source: "/library/path",
        externalId: null,
      });

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "id",
        query: "",
      });

      expect(result.suggestions).toEqual([]);
    });

    it("중복 externalId는 제거해야 한다", async () => {
      // 동일한 externalId를 가진 게임 2개
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
        externalId: "RJ123456",
        provider: "dlsite",
      });
      await seedGame(db, {
        path: "/games/game2",
        title: "Game 2",
        source: "/library/path",
        externalId: "RJ123456",
        provider: "dlsite",
      });

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "id",
        query: "RJ",
      });

      // 중복 제거되어 1개만 반환
      expect(result.suggestions).toEqual(["RJ123456"]);
    });

    it("앞부분이 일치하는 externalId를 먼저 반환해야 한다", async () => {
      await seedGame(db, {
        path: "/games/game1",
        title: "Game 1",
        source: "/library/path",
        externalId: "0123456",
        provider: "steam",
      });
      await seedGame(db, {
        path: "/games/game2",
        title: "Game 2",
        source: "/library/path",
        externalId: "123456",
        provider: "steam",
      });

      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "id",
        query: "123",
      });

      expect(result.suggestions).toEqual(["123456", "0123456"]);
    });
  });

  describe("응답 형식", () => {
    it("prefix, query, suggestions 필드를 포함해야 한다", async () => {
      const result = await getAutocompleteSuggestionsHandler({} as any, {
        prefix: "tag",
        query: "test",
      });

      expect(result).toHaveProperty("prefix", "tag");
      expect(result).toHaveProperty("query", "test");
      expect(result).toHaveProperty("suggestions");
      expect(Array.isArray(result.suggestions)).toBe(true);
    });
  });
});

// ============================================
// getRandomGameHandler — 랜덤 게임 조회
// ============================================
describe("getRandomGameHandler", () => {
  it("게임이 있으면 1개의 게임을 반환해야 한다", async () => {
    await seedGame(db, {
      path: "/games/game1",
      title: "Game 1",
      source: "/library/path",
    });
    await seedGame(db, {
      path: "/games/game2",
      title: "Game 2",
      source: "/library/path",
    });
    await seedGame(db, {
      path: "/games/game3",
      title: "Game 3",
      source: "/library/path",
    });

    const result = await getRandomGameHandler({} as any, makeSearchPayload());

    // 반드시 1개의 게임을 반환
    expect(result.game).not.toBeNull();
    expect(result.game).toHaveProperty("path");
    expect(result.game).toHaveProperty("title");
  });

  it("게임이 없으면 null을 반환해야 한다", async () => {
    const result = await getRandomGameHandler({} as any, makeSearchPayload());

    expect(result.game).toBeNull();
  });

  it("숨김 게임은 기본적으로 제외해야 한다", async () => {
    // 숨김 게임만 시드
    await seedGame(db, {
      path: "/games/hidden-game",
      title: "Hidden Game",
      source: "/library/path",
      isHidden: true,
    });

    const result = await getRandomGameHandler({} as any, makeSearchPayload());

    // 숨김 게임만 있으므로 결과 없음
    expect(result.game).toBeNull();
  });

  it("showHidden=true면 숨김 게임만 반환해야 한다", async () => {
    await seedGame(db, {
      path: "/games/visible",
      title: "Visible Game",
      source: "/library/path",
      isHidden: false,
    });
    await seedGame(db, {
      path: "/games/hidden",
      title: "Hidden Game",
      source: "/library/path",
      isHidden: true,
    });

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: {
          filters: { showHidden: true },
        },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Hidden Game");
  });

  it("즐겨찾기 필터가 적용되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/fav-game",
      title: "Fav Game",
      source: "/library/path",
      fingerprint: "fp-fav",
    });
    await seedUserGameData(db, "/games/fav-game", { isFavorite: true });

    await seedGame(db, {
      path: "/games/normal-game",
      title: "Normal Game",
      source: "/library/path",
      fingerprint: "fp-normal",
    });
    await seedUserGameData(db, "/games/normal-game", { isFavorite: false });

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: {
          filters: { showFavorites: true },
        },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Fav Game");
  });

  it("텍스트 검색 필터가 적용되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/dragon-quest",
      title: "Dragon Quest",
      source: "/library/path",
    });
    await seedGame(db, {
      path: "/games/final-fantasy",
      title: "Final Fantasy",
      source: "/library/path",
    });

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: { query: "Dragon" },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Dragon Quest");
  });

  it("tag: 필터가 적용되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/rpg-game",
      title: "RPG Game",
      source: "/library/path",
    });
    await seedGameTag(db, "/games/rpg-game", "RPG");

    await seedGame(db, {
      path: "/games/action-game",
      title: "Action Game",
      source: "/library/path",
    });
    await seedGameTag(db, "/games/action-game", "Action");

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: { query: "tag:RPG" },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("RPG Game");
  });

  it("circle: 필터가 적용되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/studio-a-game",
      title: "Studio A Game",
      source: "/library/path",
    });
    await seedGameMaker(db, "/games/studio-a-game", "Studio A");

    await seedGame(db, {
      path: "/games/studio-b-game",
      title: "Studio B Game",
      source: "/library/path",
    });
    await seedGameMaker(db, "/games/studio-b-game", "Studio B");

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: { query: "circle:A" },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Studio A Game");
  });

  it("provider: 필터가 적용되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/dlsite-game",
      title: "DLsite Game",
      source: "/library/path",
      provider: "dlsite",
      externalId: "RJ001",
    });
    await seedGame(db, {
      path: "/games/steam-game",
      title: "Steam Game",
      source: "/library/path",
      provider: "steam",
      externalId: "12345",
    });

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: { query: "provider:dlsite" },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("DLsite Game");
  });

  it("압축 파일 필터가 적용되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/compressed",
      title: "Compressed Game",
      source: "/library/path",
      isCompressFile: true,
    });
    await seedGame(db, {
      path: "/games/normal",
      title: "Normal Game",
      source: "/library/path",
      isCompressFile: false,
    });

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: {
          filters: { showCompressed: true },
        },
      }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Compressed Game");
  });

  it("관계 데이터(makers, categories, tags)가 포함되어야 한다", async () => {
    await seedGame(db, {
      path: "/games/full-game",
      title: "Full Game",
      source: "/library/path",
    });
    await seedGameMaker(db, "/games/full-game", "Studio X");
    await seedGameCategory(db, "/games/full-game", "RPG");
    await seedGameTag(db, "/games/full-game", "pixel-art");

    const result = await getRandomGameHandler({} as any, makeSearchPayload());

    expect(result.game).not.toBeNull();
    expect(result.game!.makers).toContain("Studio X");
    expect(result.game!.categories).toContain("RPG");
    expect(result.game!.tags).toContain("pixel-art");
  });

  it("다른 소스 경로의 게임은 반환하지 않아야 한다", async () => {
    await seedGame(db, {
      path: "/games/other-lib-game",
      title: "Other Library Game",
      source: "/other/library/path",
    });

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({ sourcePaths: ["/library/path"] }),
    );

    // 다른 소스 경로의 게임이므로 결과 없음
    expect(result.game).toBeNull();
  });

  it("게임이 1개만 있을 때 해당 게임을 반환해야 한다", async () => {
    await seedGame(db, {
      path: "/games/only-game",
      title: "Only Game",
      source: "/library/path",
    });

    const result = await getRandomGameHandler({} as any, makeSearchPayload());

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Only Game");
    expect(result.game!.path).toBe("/games/only-game");
  });
});

// ============================================
// searchGamesHandler — 경로 기반 텍스트 검색
// ============================================
describe("searchGamesHandler — 전체 등록 개수", () => {
  it("검색·숨김·선택 경로와 무관하게 전체 개수를 반환하고 추가·삭제를 반영한다", async () => {
    await seedGame(db, {
      path: "/games/visible",
      title: "Visible",
      source: "/library/path",
    });
    await seedGame(db, {
      path: "/games/hidden",
      title: "Hidden",
      source: "/library/path",
      isHidden: true,
    });
    await seedGame(db, {
      path: "/games/other",
      title: "Other",
      source: "/other/library",
    });

    const filtered = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { query: "Visible" } }),
    );
    expect(filtered.totalCount).toBe(1);
    expect(filtered.libraryTotalCount).toBe(3);

    const empty = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ sourcePaths: [] }),
    );
    expect(empty.totalCount).toBe(0);
    expect(empty.libraryTotalCount).toBe(3);

    const hidden = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { filters: { showHidden: true } } }),
    );
    expect(hidden.totalCount).toBe(1);
    expect(hidden.libraryTotalCount).toBe(3);

    await seedGame(db, {
      path: "/games/added",
      title: "Added",
      source: "/library/path",
    });
    expect(
      (await searchGamesHandler({} as any, makeSearchPayload()))
        .libraryTotalCount,
    ).toBe(4);
    await db("games").where("path", "/games/added").delete();
    expect(
      (await searchGamesHandler({} as any, makeSearchPayload()))
        .libraryTotalCount,
    ).toBe(3);
  });

  it("등록된 게임이 없으면 전체 개수도 0이다", async () => {
    const result = await searchGamesHandler({} as any, makeSearchPayload());
    expect(result.libraryTotalCount).toBe(0);
  });
});

describe("searchGamesHandler — 경로 검색", () => {
  it("중간 경로 폴더명으로 게임을 검색할 수 있어야 한다", async () => {
    await seedGame(db, {
      path: "/library/path/심야 서클 모음/착한 심붕이/RJ000001 良いシーズン",
      title: "良いシーズン",
      originalTitle: "RJ000001 良いシーズン",
      source: "/library/path",
    });
    await seedGame(db, {
      path: "/library/path/다른 폴더/RJ000002 別のゲーム",
      title: "別のゲーム",
      originalTitle: "RJ000002 別のゲーム",
      source: "/library/path",
    });

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { query: "착한 심붕이" } }),
    );

    expect(result.totalCount).toBe(1);
    expect(result.games[0].title).toBe("良いシーズン");
  });

  it("라이브러리 루트 폴더명으로는 매칭되지 않아야 한다", async () => {
    await seedGame(db, {
      path: "/library/방주/서브폴더/게임폴더",
      title: "게임폴더",
      originalTitle: "게임폴더",
      source: "/library/방주",
    });

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({
        sourcePaths: ["/library/방주"],
        searchQuery: { query: "방주" },
      }),
    );

    expect(result.totalCount).toBe(0);
  });

  it("제목 매칭 게임이 경로로만 매칭된 게임보다 앞에 정렬되어야 한다", async () => {
    // 경로로만 매칭 (title asc 기준으로는 가장 앞이어야 할 이름)
    await seedGame(db, {
      path: "/library/path/bar/aaa game",
      title: "aaa game",
      originalTitle: "aaa game",
      source: "/library/path",
    });
    // 제목 매칭 (title asc 기준으로는 뒤)
    await seedGame(db, {
      path: "/library/path/foo/zzz bar game",
      title: "zzz bar game",
      originalTitle: "zzz bar game",
      source: "/library/path",
    });
    // 제목 매칭 (그룹 내 정렬 확인용)
    await seedGame(db, {
      path: "/library/path/foo/bar alpha",
      title: "bar alpha",
      originalTitle: "bar alpha",
      source: "/library/path",
    });

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { query: "bar" } }),
    );

    expect(result.totalCount).toBe(3);
    // 제목 매칭 그룹 먼저 (그룹 내에서는 title asc), 경로 매칭은 뒤로
    expect(result.games.map((g) => g.title)).toEqual([
      "bar alpha",
      "zzz bar game",
      "aaa game",
    ]);
  });

  it("기존 제목 검색이 그대로 동작해야 한다 (translatedTitle 매칭)", async () => {
    await seedGame(db, {
      path: "/library/path/RJ000003",
      title: "原題タイトル",
      originalTitle: "RJ000003",
      translatedTitle: "번역된 제목",
      source: "/library/path",
    });

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { query: "번역된" } }),
    );

    expect(result.totalCount).toBe(1);
    expect(result.games[0].translatedTitle).toBe("번역된 제목");
  });

  it("검색어가 없으면 전체 게임을 기존 정렬대로 반환해야 한다", async () => {
    await seedGame(db, {
      path: "/library/path/b-game",
      title: "B Game",
      source: "/library/path",
    });
    await seedGame(db, {
      path: "/library/path/a-game",
      title: "A Game",
      source: "/library/path",
    });

    const result = await searchGamesHandler({} as any, makeSearchPayload());

    expect(result.totalCount).toBe(2);
    expect(result.games.map((g) => g.title)).toEqual(["A Game", "B Game"]);
  });

  it("경로로만 매칭된 게임에는 pathMatched=true, 제목 매칭 게임에는 false가 설정되어야 한다", async () => {
    // 경로로만 매칭
    await seedGame(db, {
      path: "/library/path/bar/aaa game",
      title: "aaa game",
      originalTitle: "aaa game",
      source: "/library/path",
    });
    // 제목 매칭
    await seedGame(db, {
      path: "/library/path/foo/bar game",
      title: "bar game",
      originalTitle: "bar game",
      source: "/library/path",
    });

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { query: "bar" } }),
    );

    const flagByTitle = Object.fromEntries(
      result.games.map((g) => [g.title, g.pathMatched]),
    );
    expect(flagByTitle["bar game"]).toBe(false);
    expect(flagByTitle["aaa game"]).toBe(true);
  });

  it("검색어가 없으면 pathMatched가 설정되지 않아야 한다", async () => {
    await seedGame(db, {
      path: "/library/path/g1",
      title: "G1",
      source: "/library/path",
    });

    const result = await searchGamesHandler({} as any, makeSearchPayload());

    expect(result.games[0].pathMatched).toBeUndefined();
  });
});

// ============================================
// 제공자(provider) 필터
// ============================================
describe("제공자 필터", () => {
  /** dlsite / steam / 미수집 게임 3개를 시드한다 */
  async function seedProviderGames(): Promise<void> {
    await seedGame(db, {
      path: "/library/path/dl-game",
      title: "DL Game",
      source: "/library/path",
      provider: "dlsite",
      externalId: "RJ000001",
    });
    await seedGame(db, {
      path: "/library/path/steam-game",
      title: "Steam Game",
      source: "/library/path",
      provider: "steam",
      externalId: "123456",
    });
    await seedGame(db, {
      path: "/library/path/unknown-game",
      title: "Unknown Game",
      source: "/library/path",
      provider: null,
      externalId: null,
    });
  }

  it("providers에 지정한 제공자의 게임만 반환해야 한다", async () => {
    await seedProviderGames();

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: { filters: { providers: ["dlsite"] } },
      }),
    );

    expect(result.totalCount).toBe(1);
    expect(result.games[0].title).toBe("DL Game");
  });

  it("providers를 여러 개 지정하면 모두 포함해야 한다", async () => {
    await seedProviderGames();

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({
        searchQuery: { filters: { providers: ["dlsite", "steam"] } },
      }),
    );

    expect(result.totalCount).toBe(2);
    expect(result.games.map((g) => g.title).sort()).toEqual([
      "DL Game",
      "Steam Game",
    ]);
  });

  it("providers가 빈 배열이면 미수집 게임을 포함해 전체를 반환해야 한다", async () => {
    await seedProviderGames();

    const result = await searchGamesHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { filters: { providers: [] } } }),
    );

    expect(result.totalCount).toBe(3);
  });

  it("랜덤 게임 선택에도 제공자 필터가 적용되어야 한다", async () => {
    await seedProviderGames();

    const result = await getRandomGameHandler(
      {} as any,
      makeSearchPayload({ searchQuery: { filters: { providers: ["steam"] } } }),
    );

    expect(result.game).not.toBeNull();
    expect(result.game!.title).toBe("Steam Game");
  });
});

describe("고급 검색 문법", () => {
  async function seed(
    name: string,
    overrides: Record<string, any> = {},
  ): Promise<string> {
    const path = `/library/path/${name}`;
    await seedGame(db, {
      path,
      title: `${name} 가상게임`,
      originalTitle: name,
      source: "/library/path",
      fingerprint: `fp-${name}`,
      ...overrides,
    });
    return path;
  }

  async function search(
    query: string,
    filters: Record<string, boolean> = {},
  ): Promise<string[]> {
    const result = await searchGames({
      sourcePaths: ["/library/path"],
      searchQuery: { query, filters },
    });
    return result.games.map((g) => g.path).sort();
  }

  async function seedDownloads(): Promise<string[]> {
    return [
      await seed("dl-high", { downloadCount: 20000 }),
      await seed("dl-low", { downloadCount: 5000 }),
      await seed("dl-none", { downloadCount: null }),
    ];
  }

  async function seedMyRatings(): Promise<string[]> {
    const low = await seed("my-low");
    const high = await seed("my-high");
    const none = await seed("my-none");
    await seedUserGameData(db, low, { rating: 2 });
    await seedUserGameData(db, high, { rating: 4 });
    return [low, high, none];
  }

  it("download>10k", async () => {
    const [high] = await seedDownloads();
    expect(await search("download>10k")).toEqual([high]);
  });

  it("제외 조건은 NULL 포함", async () => {
    const [, low, none] = await seedDownloads();
    expect(await search("-download>10k")).toEqual([low, none].sort());
  });

  it("rating:4.5", async () => {
    const hit = await seed("r-455", { externalRating: 4.55 });
    await seed("r-46", { externalRating: 4.6 });
    await seed("r-449", { externalRating: 4.49 });
    expect(await search("rating:4.5")).toEqual([hit]);
  });

  it("rating:3.7은 부동소수 오차로 3.8을 포함하지 않는다", async () => {
    const exact = await seed("r-37", { externalRating: 3.7 });
    const mid = await seed("r-375", { externalRating: 3.75 });
    await seed("r-38", { externalRating: 3.8 });
    expect(await search("rating:3.7")).toEqual([exact, mid].sort());
  });

  it("제외 조건은 유저 데이터 없는 게임 포함", async () => {
    const [low, , none] = await seedMyRatings();
    expect(await search("-myrating>3")).toEqual([low, none].sort());
  });

  it("playtime<1h", async () => {
    const short = await seed("pt-short");
    const long = await seed("pt-long");
    const none = await seed("pt-none");
    await seedUserGameData(db, short, { totalPlayTime: 1800 });
    await seedUserGameData(db, long, { totalPlayTime: 7200 });
    expect(await search("playtime<1h")).toEqual([none, short].sort());
  });

  it("size>1GB", async () => {
    const big = await seed("sz-big", { sizeBytes: 2 * 1024 ** 3 });
    await seed("sz-small", { sizeBytes: 500 * 1024 ** 2 });
    await seed("sz-none", { sizeBytes: null });
    expect(await search("size>1GB")).toEqual([big]);
  });

  it("review>=100", async () => {
    const exact = await seed("rv-100", { externalReviewCount: 100 });
    await seed("rv-99", { externalReviewCount: 99 });
    expect(await search("review>=100")).toEqual([exact]);
  });

  it("release>=2023 / release:2023-06", async () => {
    const june = await seed("rel-june", {
      publishDate: new Date(2023, 5, 10).getTime(),
    });
    const later = await seed("rel-later", {
      publishDate: new Date(2023, 6, 1).getTime(),
    });
    await seed("rel-old", { publishDate: new Date(2022, 11, 31).getTime() });
    await seed("rel-none", { publishDate: null });
    expect(await search("release>=2023")).toEqual([june, later].sort());
    expect(await search("release:2023-06")).toEqual([june]);
  });

  it("added<2025", async () => {
    const old = await seed("add-old", { createdAt: "2024-05-01 00:00:00" });
    await seed("add-new", { createdAt: "2026-01-01 00:00:00" });
    expect(await search("added<2025")).toEqual([old]);
  });

  it("lastplayed는 정수·문자열 저장 형식을 모두 비교", async () => {
    const asNumber = await seed("lp-number");
    const asText = await seed("lp-text");
    const old = await seed("lp-old");
    await seedUserGameData(db, asNumber, {
      lastPlayedAt: new Date(2026, 7, 19).getTime(),
    });
    await seedUserGameData(db, asText, { lastPlayedAt: "2026-08-20 03:00:00" });
    await seedUserGameData(db, old, {
      lastPlayedAt: new Date(2025, 2, 1).getTime(),
    });
    expect(await search("lastplayed>=2026-08")).toEqual(
      [asNumber, asText].sort(),
    );
  });

  describe("상태 필드", () => {
    let fav: string;
    let clear: string;
    let plain: string;
    let nonGame: string;

    beforeEach(async () => {
      fav = await seed("st-fav", {
        thumbnail: "thumb.jpg",
        externalId: "RJ01000000",
      });
      clear = await seed("st-clear", {
        memo: "주의 필요",
        translatedTitle: "번역된 제목",
      });
      plain = await seed("st-plain", { memo: "", translatedTitle: "" });
      nonGame = await seed("st-nongame", { hasExecutable: false });
      await seedUserGameData(db, fav, { isFavorite: true });
      await seedUserGameData(db, clear, {
        isClear: true,
        lastPlayedAt: new Date(2026, 0, 1).getTime(),
      });
    });

    it("is:fav / -is:fav", async () => {
      expect(await search("is:fav")).toEqual([fav]);
      expect(await search("-is:fav")).toEqual([clear, nonGame, plain].sort());
    });

    it("is:clear / is:played / is:translated", async () => {
      expect(await search("is:clear")).toEqual([clear]);
      expect(await search("is:played")).toEqual([clear]);
      expect(await search("is:translated")).toEqual([clear]);
    });

    it("is:game / -is:game", async () => {
      expect(await search("is:game")).toEqual([clear, fav, plain].sort());
      expect(await search("-is:game")).toEqual([nonGame]);
    });

    it("has:thumb / has:memo / has:id", async () => {
      expect(await search("has:thumb")).toEqual([fav]);
      expect(await search("has:memo")).toEqual([clear]);
      expect(await search("has:id")).toEqual([fav]);
    });

    it("memo:주의 / -memo:주의는 메모 없는 게임 포함", async () => {
      expect(await search("memo:주의")).toEqual([clear]);
      expect(await search("-memo:주의")).toEqual([fav, nonGame, plain].sort());
    });
  });

  it("is:hidden은 패널 기본값을 푼다", async () => {
    const hidden = await seed("hd-hidden", { isHidden: true });
    const visible = await seed("hd-visible");
    expect(await search("is:hidden")).toEqual([hidden]);
    expect(await search("-is:hidden")).toEqual([visible]);
  });

  it("tag=RPG / tag:RPG / provider:DLSITE", async () => {
    const rpg = await seed("tg-rpg", { provider: "dlsite" });
    const maker = await seed("tg-maker", { provider: "steam" });
    await seedGameTag(db, rpg, "RPG");
    await seedGameTag(db, maker, "RPG Maker");
    expect(await search("tag=RPG")).toEqual([rpg]);
    expect(await search("tag:RPG")).toEqual([maker, rpg].sort());
    expect(await search("provider:DLSITE")).toEqual([rpg]);
  });

  it("기존 문법 호환", async () => {
    const team = await seed("cp-team", { externalId: "RJ01000000" });
    const other = await seed("cp-other");
    await seedGameTag(db, team, "Team ABC");
    await seedGameTag(db, other, "RPG");
    await seedGameMaker(db, team, "서클A");
    await seedGameMaker(db, other, "서클B");
    expect(await search("tag:Team_ABC")).toEqual([team]);
    expect(await search("태그:RPG")).toEqual([other]);
    expect(await search("-circle:서클A")).toEqual([other]);
    expect(await search("id:RJ01")).toEqual([team]);
  });

  it("특수 문자 제목", async () => {
    const hello = await seed("sp-hello", { title: "Hello! 가상게임" });
    await seed("sp-other", { title: "다른 가상게임" });
    expect(await search("Hello!")).toEqual([hello]);
  });

  it("전각 공백이 든 제목", async () => {
    const hit = await seed("fw-hit", { title: "가상\u3000마법전" });
    await seed("fw-miss", { title: "가상 마법전" });
    expect(await search("가상\u3000마법전")).toEqual([hit]);
  });

  it("잘못된 값은 제목 검색어", async () => {
    await seedDownloads();
    expect(await search("download>abc")).toEqual([]);
  });

  it("랜덤 선택에도 같은 조건이 적용된다", async () => {
    const high = await seed("rd-high", { downloadCount: 20000 });
    await seed("rd-low", { downloadCount: 5000 });
    for (let i = 0; i < 5; i++) {
      const result = await getRandomGameHandler({} as any, {
        sourcePaths: ["/library/path"],
        searchQuery: { query: "download>10k", filters: {} },
      });
      expect(result.game?.path).toBe(high);
    }
  });
});

describe("검색 필드 SQL 매핑", () => {
  it("모든 상태 값에 SQL이 있다", () => {
    const missing = FIELD_DEFS.filter((def) => def.kind === "flag").flatMap(
      (def) =>
        (def.flags ?? [])
          .map((flag) => `${def.id}:${flag.id}`)
          .filter((key) => !FLAG_SQL[key]),
    );
    expect(missing).toEqual([]);
  });

  it("모든 숫자·날짜 필드에 식이 있다", () => {
    const missing = FIELD_DEFS.filter((def) =>
      def.kind === "date"
        ? !DATE_EXPRS[def.id]
        : ["count", "rating", "duration", "size"].includes(def.kind) &&
          !NUMBER_EXPRS[def.id],
    ).map((def) => def.id);
    expect(missing).toEqual([]);
  });
});
