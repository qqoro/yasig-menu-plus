import { describe, expect, it } from "vitest";
import {
  applyTemplate,
  getFilenameProblem,
  type TemplateContext,
} from "./rename-template.js";

const context: TemplateContext = {
  externalId: "RJ01234567",
  title: "가상 게임",
  originalTitle: "가상 게임 v1",
  translatedTitle: null,
  maker: null,
  makers: [],
  category: null,
  categories: [],
  publishDate: null,
  publishYear: null,
  tag: null,
  tags: [],
  provider: "dlsite",
};

describe("applyTemplate", () => {
  it("금지 문자를 지우고 공백을 정리", () => {
    expect(
      applyTemplate("{externalId}  {title}", { ...context, title: 'A: "B"?' }),
    ).toBe("RJ01234567 A B");
  });

  it("끝의 점과 공백은 지움 (탐색기에서 열 수 없는 이름 방지)", () => {
    expect(
      applyTemplate("{title}", { ...context, title: "가상 게임... " }),
    ).toBe("가상 게임");
  });

  it("예약 이름이 되면 뒤에 _ 를 붙임", () => {
    expect(applyTemplate("{title}", { ...context, title: "nul" })).toBe("nul_");
    expect(applyTemplate("{title}", { ...context, title: "COM1" })).toBe(
      "COM1_",
    );
  });

  it("예약 이름이 단어 일부일 뿐이면 그대로", () => {
    expect(applyTemplate("{title}", { ...context, title: "Console" })).toBe(
      "Console",
    );
  });
});

describe("getFilenameProblem", () => {
  it.each([
    ["가상 게임", null],
    ["가상 게임 v1.2", null],
    ["Console", null],
  ])("%s → 문제 없음", (name, expected) => {
    expect(getFilenameProblem(name)).toBe(expected);
  });

  it.each([
    ["", "이름이 비어 있습니다"],
    ["가상 게임?", "파일명에 쓸 수 없는 문자가 있습니다"],
    ["가상 게임.", "이름이 점이나 공백으로 끝나면 탐색기에서 열 수 없습니다"],
    ["가상 게임 ", "이름이 점이나 공백으로 끝나면 탐색기에서 열 수 없습니다"],
    ["NUL.zip", "Windows에서 쓸 수 없는 예약된 이름입니다"],
    ["aux", "Windows에서 쓸 수 없는 예약된 이름입니다"],
  ])("%j → %s", (name, text) => {
    expect(getFilenameProblem(name)?.text).toBe(text);
  });
});
