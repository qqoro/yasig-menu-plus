import { describe, expect, it } from "vitest";
import { isSameOrSubPath } from "./path-contains.js";

describe("isSameOrSubPath", () => {
  it("같은 경로는 대소문자·끝 구분자와 무관하게 포함으로 본다", () => {
    expect(isSameOrSubPath("D:\\Games", "d:\\games\\")).toBe(true);
  });

  it("하위 경로는 포함, 상위 경로는 포함이 아니다", () => {
    expect(isSameOrSubPath("D:\\Games\\RPG\\A", "D:\\Games")).toBe(true);
    expect(isSameOrSubPath("D:\\Games", "D:\\Games\\RPG")).toBe(false);
  });

  it("이름 앞부분만 같은 형제 폴더는 포함이 아니다", () => {
    expect(isSameOrSubPath("D:\\Games2\\A", "D:\\Games")).toBe(false);
  });

  it("드라이브 루트는 그 아래 모든 경로를 포함한다", () => {
    expect(isSameOrSubPath("D:\\Games", "D:\\")).toBe(true);
    expect(isSameOrSubPath("/library/a", "/")).toBe(true);
  });

  it("구분자 종류가 달라도 비교한다", () => {
    expect(isSameOrSubPath("/library/a/b", "\\library\\a")).toBe(true);
  });
});
