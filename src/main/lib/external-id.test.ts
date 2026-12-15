import { describe, expect, it } from "vitest";
import {
  extractCienId,
  extractFanzaId,
  extractDlsiteId,
  extractExternalId,
  extractExternalIdFromPath,
  extractGetchuId,
  extractItchId,
  extractSteamId,
  extractVndbId,
  hasExternalId,
} from "./external-id.js";

describe("extractFanzaId", () => {
  it.each([
    ["[FANZA-maker_d_123]", "maker_d_123"],
    ["[FANZA-d_game]", "d_game"],
    ["[d_216826] https://example.com", "d_216826"],
  ])("상품 코드 전체와 별도 텍스트를 유지: %s", (input, expected) => {
    expect(extractFanzaId(input)).toBe(expected);
  });
  it.each([
    ["[d_216826] 게임", "d_216826"],
    ["D_216826", "d_216826"],
    ["[FANZA-debo_0158] 게임", "debo_0158"],
    ["[FANZA]debo_0158", "debo_0158"],
    ["FANZA_cveaa_wws4zq2j", "cveaa_wws4zq2j"],
    ["FANZAdebo_0158", "debo_0158"],
    ["FANZA-debo_0158_v2", "debo_0158_v2"],
    [
      "https://www.dmm.co.jp/dc/doujin/-/detail/=/cid=d_216826/?a=1",
      "d_216826",
    ],
    ["https://dlsoft.dmm.co.jp/detail/DEBO_0158/?a=1", "debo_0158"],
  ])("%s → %s", (text, id) => expect(extractFanzaId(text)).toBe(id));

  it.each([
    "xd_216826",
    "d_216826abc",
    "d-216826",
    "debo_0158",
    "xFANZA-debo_0158",
    "FANZA-123_456",
    "FANZA-debo_",
    "https://evil-dmm.co.jp/dc/doujin/-/detail/=/cid=d_216826/",
    "https://dlsoft.dmm.co.jp.example.com/detail/debo_0158/",
    "https://www.dmm.co.jp/unrelated/d_216826/",
  ])("인식 제외: %s", (text) => expect(extractFanzaId(text)).toBeUndefined());

  it.each([
    ["GC123 FANZA-debo_0158", "getchu"],
    ["FANZA-debo_0158 ITCH-maker.game", "fanza"],
    ["ITCH-maker.game CE123-456", "itch"],
    ["D:/RJ01234567/[d_216826] 게임", "fanza"],
    ["D:/[d_216826]/v562", "fanza"],
  ])("우선순위: %s", (text, provider) => {
    expect(extractExternalIdFromPath(text)?.provider).toBe(provider);
  });
});

describe("extractDlsiteId", () => {
  it.each([
    ["RJ01234567 샘플 게임", "RJ01234567", "기본"],
    ["[RJ01234567] 샘플 게임", "RJ01234567", "대괄호"],
    ["rj123456", "RJ123456", "소문자는 대문자로 정규화"],
    ["BJ123456", "BJ123456", "BJ"],
    ["VJ123456", "VJ123456", "VJ"],
    ["RJ-01234567", "RJ01234567", "하이픈 구분자"],
    ["RJ_01234567", "RJ01234567", "언더스코어 구분자"],
    ["[RJ]01234567", "RJ01234567", "대괄호 구분자"],
    ["RJ(01234567)", "RJ01234567", "소괄호 구분자"],
    ["샘플_RJ01234567", "RJ01234567", "언더스코어 뒤"],
    ["購入RJ01234567", "RJ01234567", "일본어 뒤"],
    ["product_id/RJ01234567.html", "RJ01234567", "작품 URL"],
  ])("%s → %s (%s)", (input, expected) => {
    expect(extractDlsiteId(input)).toBe(expected);
  });

  it.each([
    ["XRJ01234567", "앞에 영문"],
    ["2RJ01234567", "앞에 숫자"],
    ["RJ 01234567", "공백은 구분자 아님"],
    ["RJ.01234567", "마침표는 구분자 아님"],
    ["RJ12345", "5자리"],
    ["RJ123456789", "9자리"],
    ["RJ01234567abc", "뒤에 영문"],
  ])("%s → 인식 안 함 (%s)", (input) => {
    expect(extractDlsiteId(input)).toBeUndefined();
  });
});

describe("extractSteamId", () => {
  it.each([
    ["ST1234560 샘플", "1234560", "ST"],
    ["st1234560", "1234560", "소문자 st"],
    ["steam1234560", "1234560", "steam"],
    ["STEAM-1234560", "1234560", "STEAM + 하이픈"],
    ["steam_1234560", "1234560", "steam + 언더스코어"],
    ["[ST]1234560", "1234560", "대괄호 구분자"],
    ["ST(1234560)", "1234560", "소괄호 구분자"],
    [
      "https://store.steampowered.com/app/1234560/Sample_Game/",
      "1234560",
      "상점 URL",
    ],
    [
      "https://store.steampowered.com/app/570/",
      "570",
      "상점 URL은 자릿수 제한 없음",
    ],
  ])("%s → %s (%s)", (input, expected) => {
    expect(extractSteamId(input)).toBe(expected);
  });

  it.each([
    ["steam 1234560", "공백 구분"],
    ["steam sample 12345", "steam 뒤 다른 단어"],
    ["Latest12345", "단어 안의 st"],
    ["Test2024", "단어 안의 st 2"],
    ["SteamLibrary", "숫자 없음"],
    ["ST123", "3자리"],
    ["ST123456789", "9자리"],
  ])("%s → 인식 안 함 (%s)", (input) => {
    expect(extractSteamId(input)).toBeUndefined();
  });
});

describe("extractGetchuId", () => {
  it.each([
    ["GC123456 샘플", "123456", "GC"],
    ["GETCHU-123456", "123456", "GETCHU + 하이픈"],
    ["[GC]123456", "123456", "대괄호 구분자"],
    ["샘플_GC123456", "123456", "언더스코어 뒤"],
    [
      "https://www.getchu.com/soft.phtml?id=1234567",
      "1234567",
      "soft.phtml URL",
    ],
    ["https://www.getchu.com/item/1234567/", "1234567", "item URL"],
  ])("%s → %s (%s)", (input, expected) => {
    expect(extractGetchuId(input)).toBe(expected);
  });

  it.each([
    ["XGC123456", "앞에 영문"],
    ["GC12345678", "8자리"],
    ["GC 123456", "공백 구분"],
  ])("%s → 인식 안 함 (%s)", (input) => {
    expect(extractGetchuId(input)).toBeUndefined();
  });
});

describe("extractCienId", () => {
  it.each([
    ["CE123-456 샘플", "123-456", "CE"],
    ["CIEN-123-456", "123-456", "CIEN + 하이픈"],
    ["CI-EN_123-456", "123-456", "CI-EN + 언더스코어"],
    ["CE123article456", "123-456", "article 형식"],
    ["CIENCREATOR123ARTICLE456", "123-456", "대문자 creator/article"],
    ["https://ci-en.net/creator/123/article/456", "123-456", "ci-en.net URL"],
    [
      "https://ci-en.dlsite.com/creator/123/article/456",
      "123-456",
      "ci-en.dlsite.com URL",
    ],
  ])("%s → %s (%s)", (input, expected) => {
    expect(extractCienId(input)).toBe(expected);
  });

  it.each([
    ["PRICE123-456", "단어 안의 ce"],
    ["CE-123", "글 번호 없음"],
    ["CE 123-456", "공백 구분"],
  ])("%s → 인식 안 함 (%s)", (input) => {
    expect(extractCienId(input)).toBeUndefined();
  });
});

describe("extractItchId", () => {
  it.each([
    ["ITCH-maker.some-game", "maker.some-game", "하이픈 구분"],
    ["ITCHmaker.some-game", "maker.some-game", "구분자 없음"],
    ["[ITCH]maker.some-game 제목", "maker.some-game", "대괄호"],
    ["ITCH_maker.some-game", "maker.some-game", "언더스코어"],
    ["ITCH-Maker.Some-Game", "maker.some-game", "대소문자 → 소문자"],
    ["ITCH-maker.some-game.zip", "maker.some-game", "확장자"],
    ["ITCH-maker.some-game v1.2", "maker.some-game", "버전 표기"],
    ["ITCH-maker.some-game-", "maker.some-game", "끝 하이픈 제외"],
    ["ITCH-my-studio.some-game", "my-studio.some-game", "제작자 하이픈"],
    // itch.io 주소에는 _ 가 없음 (밑줄은 - 로 바뀜) — _ 뒤는 버전 등으로 보고 끊음
    ["ITCH-maker.some-game_v2", "maker.some-game", "언더스코어 뒤 버전"],
    ["https://maker.itch.io/some-game", "maker.some-game", "상점 URL"],
    [
      "https://maker.itch.io/some-game/data.json",
      "maker.some-game",
      "URL 하위 경로",
    ],
  ])("%s → %s (%s)", (input, expected) => {
    expect(extractItchId(input)).toBe(expected);
  });

  it.each([
    ["xITCH-maker.some-game", "앞에 영문"],
    ["ITCH-maker", "슬러그 없음"],
    ["ITCH-.some-game", "제작자 없음"],
    ["Switch.game", "단어 안의 itch"],
  ])("%s → 인식 안 함 (%s)", (input) => {
    expect(extractItchId(input)).toBeUndefined();
  });
});

describe("extractVndbId", () => {
  it.each([
    ["v562 Sample Title", "562", "v"],
    ["vn4 Sample Title", "4", "vn"],
    ["https://vndb.org/v7", "7", "URL은 1자리도 인식"],
  ])("%s → %s (%s)", (input, expected) => {
    expect(extractVndbId(input)).toBe(expected);
  });

  it.each([
    ["Sample v-2024", "구분자 허용 안 함"],
    ["Sample (v)1234", "괄호 구분자 허용 안 함"],
    ["Sample v1.02", "버전 표기"],
    ["C:\\Games\\v12\\Sample", "상위 폴더의 코드"],
  ])("%s → 인식 안 함 (%s)", (input) => {
    expect(extractVndbId(input)).toBeUndefined();
  });
});

describe("extractExternalId", () => {
  it("여러 코드가 있으면 제공자 우선순위(DLsite → Steam → Getchu → Ci-en → VNDB)를 따름", () => {
    expect(extractExternalId("ST1234560 RJ01234567")).toEqual({
      provider: "dlsite",
      id: "RJ01234567",
    });
    expect(extractExternalId("v562 GC123456")).toEqual({
      provider: "getchu",
      id: "123456",
    });
  });

  it("코드가 없으면 undefined", () => {
    expect(extractExternalId("샘플 게임")).toBeUndefined();
  });
});

describe("hasExternalId", () => {
  it.each([
    ["RJ01234567 샘플 음성", true],
    ["steam_1234560", true],
    ["GC123456", true],
    ["CE123-456", true],
    ["vn4 샘플", true],
    ["ITCH-maker.some-game", true],
    ["샘플 음성", false],
    ["Test2024", false],
  ])("%s → %s", (input, expected) => {
    expect(hasExternalId(input)).toBe(expected);
  });
});

describe("extractExternalIdFromPath", () => {
  it("게임 폴더에 코드가 없으면 상위 폴더의 코드를 씀", () => {
    expect(
      extractExternalIdFromPath("D:\\Games\\RJ01234567 샘플\\SampleGame"),
    ).toEqual({ provider: "dlsite", id: "RJ01234567" });
  });

  it("여러 단계에 코드가 있으면 게임에 가까운 쪽을 우선", () => {
    expect(
      extractExternalIdFromPath("D:/RJ00000001 묶음/RJ01234567 샘플"),
    ).toEqual({ provider: "dlsite", id: "RJ01234567" });
  });

  it("가까운 폴더의 하위 우선순위 코드가 먼 폴더의 상위 우선순위 코드보다 앞섬", () => {
    expect(
      extractExternalIdFromPath("D:\\RJ01234567 묶음\\GC123456 샘플"),
    ).toEqual({ provider: "getchu", id: "123456" });
  });

  it("VNDB는 다른 코드가 어디에도 없을 때만 게임 폴더명에서 찾음", () => {
    expect(
      extractExternalIdFromPath("D:\\RJ01234567 샘플\\Sample v12"),
    ).toEqual({ provider: "dlsite", id: "RJ01234567" });
    expect(extractExternalIdFromPath("D:\\Games\\v562 Sample")).toEqual({
      provider: "vndb",
      id: "562",
    });
    expect(extractExternalIdFromPath("D:\\v562\\Sample")).toBeUndefined();
  });

  it("itch 코드는 상위 폴더에서도 찾음", () => {
    expect(
      extractExternalIdFromPath("D:\\Games\\ITCH-maker.some-game\\Game"),
    ).toEqual({ provider: "itch", id: "maker.some-game" });
  });

  it("itch 코드가 VNDB 코드보다 우선", () => {
    expect(extractExternalIdFromPath("D:/ITCH-maker.some-game v562")).toEqual({
      provider: "itch",
      id: "maker.some-game",
    });
  });

  it("경로 중간의 단어 속 접두어는 무시 (SteamLibrary, Test2024)", () => {
    expect(
      extractExternalIdFromPath(
        "D:\\SteamLibrary\\Games2024\\Test2024\\Sample",
      ),
    ).toBeUndefined();
  });
});
