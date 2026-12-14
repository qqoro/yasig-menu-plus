import { describe, expect, it } from "vitest";
import {
  hasPositiveFlag,
  parseSearch,
  quoteText,
  serializeConditions,
  textOf,
} from "./index.js";

function first(input: string) {
  return parseSearch(input).tree.children[0];
}

describe("parseSearch 조건", () => {
  it("기본 조건", () => {
    expect(first("download>10k")).toMatchObject({
      kind: "condition",
      field: "download",
      op: ">",
      value: { type: "number", value: 10000, step: 1000 },
    });
  });

  it.each([
    ["download:>10", ">"],
    ["download>=10", ">="],
    ["download:>=10", ">="],
    ["rating=4", "="],
    ["rating:=4", "="],
  ])("연산자 형태 %s", (input, op) => {
    expect(first(input)).toMatchObject({ kind: "condition", op });
  });

  it.each([
    ["다운로드>10", "download"],
    ["별점>=4", "rating"],
    ["태그:RPG", "tag"],
  ])("한글 필드 %s", (input, field) => {
    expect(first(input)).toMatchObject({ kind: "condition", field });
  });

  it("대소문자", () => {
    expect(first("Download>10")).toMatchObject({ field: "download" });
    expect(first("TAG:rpg")).toMatchObject({
      field: "tag",
      value: { type: "text", value: "rpg" },
    });
  });

  it("제외", () => {
    expect(first("-tag:공포")).toMatchObject({
      kind: "not",
      child: { kind: "condition", field: "tag", raw: "-tag:공포" },
    });
  });

  it("따옴표 값", () => {
    expect(first('circle:"Team ABC"')).toMatchObject({
      field: "circle",
      value: { type: "text", value: "Team ABC" },
    });
  });

  it("따옴표 이스케이프", () => {
    expect(first('"Say \\"Hi\\""')).toMatchObject({
      kind: "text",
      value: 'Say "Hi"',
    });
  });

  it("닫히지 않은 따옴표", () => {
    expect(first('circle:"Team ABC')).toMatchObject({
      field: "circle",
      value: { type: "text", value: "Team ABC" },
    });
  });

  it("단어 전체 따옴표는 텍스트", () => {
    expect(first('"memo:abc"')).toMatchObject({
      kind: "text",
      value: "memo:abc",
    });
  });

  it.each(["Hello!", "Alice's", "Fate/stay", "Steins;Gate", "Re:Zero"])(
    "특수 문자 제목은 텍스트 %s",
    (input) => {
      const result = parseSearch(input);
      expect(result.tree.children).toEqual([
        { kind: "text", value: input, raw: input },
      ]);
      expect(result.warnings).toEqual([]);
    },
  );

  it("텍스트 앞 -", () => {
    expect(first("-Remake-")).toMatchObject({
      kind: "text",
      value: "-Remake-",
    });
  });

  it.each(["download>", "tag:"])("빈 값 무시 %s", (input) => {
    const result = parseSearch(input);
    expect(result.tree.children).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it.each(["rating>4.", "release>202", "release>2023-", "size>1g", "is:fa"])(
    "입력 중인 값은 경고 없이 무시 %s",
    (input) => {
      const result = parseSearch(input);
      expect(result.tree.children).toEqual([]);
      expect(result.warnings).toEqual([]);
    },
  );

  it.each([
    "is:숨기",
    "is:숨ㄱ",
    "is:겡",
    "is:번여",
    "is:즐겨차",
    "is:즑",
    "has:썸ㄴ",
    "상태:클ㄹ",
    "상태:클링",
  ])("한글 상태 값 조합 중에는 경고 없이 무시 %s", (input) => {
    const result = parseSearch(input);
    expect(result.tree.children).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("전각 공백은 단어를 나누지 않는다", () => {
    const result = parseSearch("魔法\u3000少女");
    expect(result.tree.children).toEqual([
      { kind: "text", value: "魔法\u3000少女", raw: "魔法\u3000少女" },
    ]);
    expect(textOf(result.tree)).toBe("魔法\u3000少女");
  });

  it("NBSP도 단어를 나누지 않는다", () => {
    expect(parseSearch("가상\u00a0제목").tree.children).toHaveLength(1);
  });

  it("탭과 줄바꿈은 단어를 나눈다", () => {
    expect(parseSearch("가상\t제목\n작품").tree.children).toHaveLength(3);
  });

  it("잘못된 값은 텍스트로", () => {
    const result = parseSearch("Size:Matters");
    expect(result.tree.children).toEqual([
      { kind: "text", value: "Size:Matters", raw: "Size:Matters" },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("비교 연산자 잘못된 값은 경고", () => {
    const result = parseSearch("download>abc");
    expect(result.tree.children[0]).toMatchObject({
      kind: "text",
      value: "download>abc",
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].raw).toBe("download>abc");
  });

  it("텍스트 필드에 비교 연산자", () => {
    const result = parseSearch("tag>RPG");
    expect(result.tree.children[0]).toMatchObject({ kind: "text" });
    expect(result.warnings).toHaveLength(1);
  });

  it("상태 필드 잘못된 값", () => {
    const result = parseSearch("is:foo");
    expect(result.tree.children[0]).toMatchObject({ kind: "text" });
    expect(result.warnings).toHaveLength(1);
  });

  it("상태 값 한글", () => {
    expect(first("is:즐겨찾기")).toMatchObject({
      kind: "condition",
      value: { type: "flag", flag: "fav" },
    });
  });

  it("상태 값 한글 숨김", () => {
    expect(first("is:숨김")).toMatchObject({
      kind: "condition",
      value: { type: "flag", flag: "hidden" },
    });
  });

  it("한 자리 월 날짜", () => {
    expect(first("release:2023-6")).toMatchObject({
      kind: "condition",
      value: {
        type: "date",
        start: new Date(2023, 5, 1).getTime(),
        end: new Date(2023, 6, 1).getTime(),
      },
    });
  });

  it.each(["release>2023-0", "release>2023-06-0"])(
    "두 자리 날짜 입력 중은 경고 없이 무시 %s",
    (input) => {
      const result = parseSearch(input);
      expect(result.tree.children).toEqual([]);
      expect(result.warnings).toEqual([]);
    },
  );

  it("날짜", () => {
    expect(first("release:2023-06")).toMatchObject({
      kind: "condition",
      value: {
        type: "date",
        start: new Date(2023, 5, 1).getTime(),
        end: new Date(2023, 6, 1).getTime(),
      },
    });
  });

  it("복합", () => {
    const { tree } = parseSearch("마법 download>10k 소녀 -is:clear");
    expect(tree.children.map((n) => n.kind)).toEqual([
      "text",
      "condition",
      "text",
      "not",
    ]);
    expect(textOf(tree)).toBe("마법 소녀");
    expect(serializeConditions(tree)).toBe("download>10k -is:clear");
  });
});

describe("quoteText", () => {
  it("따옴표를 이스케이프하고 다시 파싱하면 원문", () => {
    const quoted = quoteText('Say "Hi"');
    expect(quoted).toBe('"Say \\"Hi\\""');
    expect(first(quoted)).toMatchObject({ kind: "text", value: 'Say "Hi"' });
  });
});

describe("hasPositiveFlag", () => {
  it("긍정 상태만 true", () => {
    expect(hasPositiveFlag(parseSearch("is:hidden").tree, "is", "hidden")).toBe(
      true,
    );
    expect(
      hasPositiveFlag(parseSearch("-is:hidden").tree, "is", "hidden"),
    ).toBe(false);
    expect(hasPositiveFlag(parseSearch("is:숨김").tree, "is", "hidden")).toBe(
      true,
    );
  });
});
