import { describe, expect, it, vi } from "vitest";

vi.mock("../db/db-manager.js", () => ({ db: vi.fn() }));
vi.mock("../store.js", () => ({ getEnableGoogleCollector: () => false }));
vi.mock("../services/user-game-data.js", () => ({
  updateUserGameDataExternalKey: vi.fn(),
}));
vi.mock("../utils/downloader.js", () => ({
  downloadImage: vi.fn(),
  deleteImage: vi.fn(),
}));
vi.mock("../utils/image-path.js", () => ({ toAbsolutePath: (p: string) => p }));
vi.mock("steam-user", () => ({ default: class {} }));
vi.mock("../utils/logger.js", () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

import { getCollectorUrl } from "./registry.js";

// ============================================
// getCollectorUrl 테스트
// ============================================
describe("getCollectorUrl", () => {
  const testCases: [string | null, string | null, string | null, string][] = [
    // ===== DLSite =====
    [
      "dlsite",
      "RJ123456",
      "https://www.dlsite.com/maniax/work/=/product_id/RJ123456.html",
      "DLSite URL",
    ],
    [
      "DLSite",
      "RJ12345678",
      "https://www.dlsite.com/maniax/work/=/product_id/RJ12345678.html",
      "DLSite 대문자",
    ],
    [
      "dlsite",
      "BJ123456",
      "https://www.dlsite.com/maniax/work/=/product_id/BJ123456.html",
      "DLSite BJ 코드",
    ],

    // ===== Steam =====
    [
      "steam",
      "123456",
      "https://store.steampowered.com/app/123456/",
      "Steam URL",
    ],
    [
      "STEAM",
      "12345678",
      "https://store.steampowered.com/app/12345678/",
      "Steam 대문자",
    ],

    // ===== Getchu =====
    ["getchu", "123456", "https://www.getchu.com/item/123456/", "Getchu URL"],
    [
      "GETCHU",
      "1234567",
      "https://www.getchu.com/item/1234567/",
      "Getchu 대문자",
    ],

    // ===== FANZA =====
    [
      "fanza",
      "d_216826",
      "https://www.dmm.co.jp/dc/doujin/-/detail/=/cid=d_216826/",
      "FANZA 동인",
    ],

    // ===== itch.io =====
    [
      "itch",
      "maker.some-game",
      "https://maker.itch.io/some-game",
      "itch.io URL",
    ],

    // ===== VNDB =====
    ["vndb", "12345", "https://vndb.org/v12345", "VNDB URL"],

    // ===== Cien =====
    [
      "cien",
      "12345-67890",
      "https://ci-en.net/creator/12345/article/67890",
      "Cien URL",
    ],
    [
      "CIEN",
      "123-456",
      "https://ci-en.net/creator/123/article/456",
      "Cien 대문자",
    ],

    // ===== null/undefined 케이스 =====
    [null, "RJ123456", null, "provider null"],
    ["dlsite", null, null, "externalId null"],
    [null, null, null, "둘 다 null"],

    // ===== 지원하지 않는 provider =====
    ["unknown", "123456", null, "지원하지 않는 provider"],
    ["google", "게임이름", null, "Google은 URL 없음"],
  ];

  it.each(testCases)(
    "%s, %s → %s (%s)",
    (provider, externalId, expected, _desc) => {
      expect(getCollectorUrl(provider, externalId)).toBe(expected);
    },
  );
});
