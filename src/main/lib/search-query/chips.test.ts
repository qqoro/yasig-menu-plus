import { describe, expect, it } from "vitest";
import { removeWord, searchChips } from "./index.js";

describe("searchChips", () => {
  it("조건·제외·상태·경고를 순서대로 만들고 제목 검색어는 뺀다", () => {
    expect(
      searchChips(
        "마법소녀 download>10k -tag:공포 is:fav rating>=4.2 download>abc",
      ),
    ).toEqual([
      {
        kind: "condition",
        raw: "download>10k",
        label: "다운로드",
        op: ">",
        value: "10k",
      },
      {
        kind: "excluded",
        raw: "-tag:공포",
        label: "태그",
        op: "",
        value: "공포",
      },
      {
        kind: "condition",
        raw: "is:fav",
        label: "상태",
        op: "",
        value: "즐겨찾기",
      },
      {
        kind: "condition",
        raw: "rating>=4.2",
        label: "별점",
        op: "≥",
        value: "4.2",
      },
      {
        kind: "warning",
        raw: "download>abc",
        label: "",
        op: "",
        value: "숫자가 아니라서 제목 검색어로 처리했어요",
      },
    ]);
  });

  it("제목 검색어만 있으면 뱃지가 없다", () => {
    expect(searchChips("마법소녀 Size:Matters")).toEqual([]);
  });

  it("따옴표 값은 따옴표를 벗겨 보여준다", () => {
    expect(searchChips('circle:"Team ABC"')).toEqual([
      {
        kind: "condition",
        raw: 'circle:"Team ABC"',
        label: "서클",
        op: "",
        value: "Team ABC",
      },
    ]);
  });

  it("숫자·날짜의 :는 =로, <=는 ≤로 보여준다", () => {
    expect(
      searchChips("rating:4.5 release<=2023 tag=RPG").map((c) => c.op),
    ).toEqual(["=", "≤", "="]);
  });

  it("한글 필드와 한글 상태 값도 같은 라벨을 쓴다", () => {
    expect(searchChips("상태:즐겨찾기 다운로드>1k")).toEqual([
      {
        kind: "condition",
        raw: "상태:즐겨찾기",
        label: "상태",
        op: "",
        value: "즐겨찾기",
      },
      {
        kind: "condition",
        raw: "다운로드>1k",
        label: "다운로드",
        op: ">",
        value: "1k",
      },
    ]);
  });

  it("입력 중인 값은 뱃지를 만들지 않는다", () => {
    expect(searchChips("rating>4. is:숨ㄱ download>")).toEqual([]);
  });
});

describe("removeWord", () => {
  it("가운데 단어를 지우고 공백을 하나로 맞춘다", () => {
    expect(removeWord("마법 download>10k tag:RPG", "download>10k")).toBe(
      "마법 tag:RPG",
    );
  });

  it("맨 앞과 맨 뒤 단어를 지운다", () => {
    expect(removeWord("tag:RPG 마법", "tag:RPG")).toBe("마법");
    expect(removeWord("마법 tag:RPG", "tag:RPG")).toBe("마법");
    expect(removeWord("tag:RPG", "tag:RPG")).toBe("");
  });

  it("같은 단어가 여러 번 있으면 첫 번째만 지운다", () => {
    expect(removeWord("tag:A tag:A", "tag:A")).toBe("tag:A");
  });

  it("단어의 일부만 같은 경우는 지우지 않는다", () => {
    expect(removeWord("tag:RPGMaker -tag:RPG", "tag:RPG")).toBe(
      "tag:RPGMaker -tag:RPG",
    );
  });

  it("공백이 든 따옴표 값도 한 단어로 지운다", () => {
    expect(removeWord('circle:"Team ABC" 마법', 'circle:"Team ABC"')).toBe(
      "마법",
    );
  });

  it("전각 공백은 단어 경계로 보지 않는다", () => {
    expect(removeWord("魔法　tag:A tag:A", "tag:A")).toBe("魔法　tag:A");
  });
});
