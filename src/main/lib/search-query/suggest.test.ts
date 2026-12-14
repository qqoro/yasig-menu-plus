import { describe, expect, it } from "vitest";
import { FIELD_DEFS, resolveField } from "./fields.js";
import {
  describeSuggestion,
  jamoOf,
  koreanPartials,
  suggestFieldNames,
  suggestFlagValues,
} from "./suggest.js";

describe("koreanPartials", () => {
  it("태그", () => {
    expect([...koreanPartials("태그")].sort()).toEqual(
      ["ㅌ", "태", "태ㄱ", "태그", "택"].sort(),
    );
  });

  it("서클", () => {
    expect(koreanPartials("서클")).toEqual(
      expect.arrayContaining(["서ㅋ", "섴", "서크", "서클"]),
    );
  });

  it("카테고리", () => {
    expect(koreanPartials("카테고리")).toEqual(
      expect.arrayContaining(["카ㅌ", "캍", "카테", "카텍", "카테고리"]),
    );
  });
});

describe("jamoOf", () => {
  it("음절을 자모로 풀고 겹모음·겹받침도 나눈다", () => {
    expect(jamoOf("숨김")).toBe("ㅅㅜㅁㄱㅣㅁ");
    expect(jamoOf("즑")).toBe("ㅈㅡㄹㄱ");
    expect(jamoOf("과")).toBe("ㄱㅗㅏ");
    expect(jamoOf("의")).toBe("ㅇㅡㅣ");
  });

  it("낱자모도 같은 순서로 푼다", () => {
    expect(jamoOf("ㄺ")).toBe("ㄹㄱ");
    expect(jamoOf("ㅘ")).toBe("ㅗㅏ");
    expect(jamoOf("숨ㄱ")).toBe("ㅅㅜㅁㄱ");
  });

  it("한글이 아닌 문자는 그대로", () => {
    expect(jamoOf("fav")).toBe("fav");
  });
});

describe("suggestFieldNames", () => {
  it("빈 입력은 영문 필드를 모두 보여준 뒤 한글 필드를 보여줌", () => {
    const r = suggestFieldNames("");
    expect(r).toHaveLength(34);
    expect(r.slice(0, 17)).toEqual(FIELD_DEFS.map((d) => `${d.en}:`));
    expect(r.slice(17)).toEqual(FIELD_DEFS.map((d) => `${d.ko}:`));
  });

  it("영문 startsWith", () => {
    expect(suggestFieldNames("t")).toEqual(["tag:"]);
    expect(suggestFieldNames("c")).toEqual(["circle:", "category:"]);
  });

  it("한글 입력 중간 상태", () => {
    expect(suggestFieldNames("태")).toContain("태그:");
    expect(suggestFieldNames("ㄷ")).toContain("다운로드:");
  });

  it("일치 없음", () => {
    expect(suggestFieldNames("zzz")).toEqual([]);
  });
});

describe("suggestFlagValues", () => {
  const is = resolveField("is")!;

  it("영문 startsWith", () => {
    expect(suggestFlagValues(is, "f")).toEqual(["fav"]);
  });

  it("빈 입력은 전체 14개", () => {
    const r = suggestFlagValues(is, "");
    expect(r).toHaveLength(14);
    expect(r.slice(0, 4)).toEqual(["fav", "즐겨찾기", "clear", "클리어"]);
    expect(r).toEqual(expect.arrayContaining(["game", "게임"]));
  });

  it.each([
    ["숨ㄱ", "숨김"],
    ["숨기", "숨김"],
    ["즑", "즐겨찾기"],
    ["겡", "게임"],
  ])("한글 조합 중 %s 에 %s 제안", (input, expected) => {
    expect(suggestFlagValues(is, input)).toContain(expected);
  });

  it("썸ㄴ 에 썸네일 제안", () => {
    expect(suggestFlagValues(resolveField("has")!, "썸ㄴ")).toEqual(["썸네일"]);
  });

  it("flags 없는 필드는 빈 배열", () => {
    expect(suggestFlagValues(resolveField("tag")!, "")).toEqual([]);
  });
});

describe("describeSuggestion", () => {
  it("값을 고르는 필드는 라벨만", () => {
    expect(describeSuggestion(null, "tag:")).toBe("태그");
    expect(describeSuggestion(null, "is:")).toBe("작품 상태");
    expect(describeSuggestion(null, "아이디:")).toBe("외부 작품 ID");
  });

  it("비교하는 필드는 라벨과 예시", () => {
    expect(describeSuggestion(null, "download:")).toBe(
      "다운로드 수 · download>10k",
    );
    expect(describeSuggestion(null, "발매일:")).toBe(
      "발매일 · release>2023-06",
    );
  });

  it("상태 값은 플래그 라벨", () => {
    expect(describeSuggestion("is", "fav")).toBe("즐겨찾기한 작품");
    expect(describeSuggestion("상태", "즐겨찾기")).toBe("즐겨찾기한 작품");
    expect(describeSuggestion("has", "thumb")).toBe("썸네일이 있는 작품");
  });

  it("DB에서 온 값은 설명 없음", () => {
    expect(describeSuggestion("tag", "RPG")).toBeUndefined();
    expect(describeSuggestion("provider", "dlsite")).toBeUndefined();
  });
});
