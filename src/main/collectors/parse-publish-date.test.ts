import { describe, expect, it } from "vitest";
import { parsePublishDate } from "./parse-publish-date.js";

describe("parsePublishDate", () => {
  it.each([undefined, null, "", "   "])(
    "값이 없으면 null (오늘 날짜가 되지 않음): %j",
    (input) => {
      expect(parsePublishDate(input)).toBeNull();
    },
  );

  it("형식이 틀리면 null", () => {
    expect(parsePublishDate("発売日未定")).toBeNull();
  });

  it("Getchu 형식(YYYY/MM/DD)을 로컬 자정으로", () => {
    const date = parsePublishDate(" 2023/06/01 ");
    expect(date?.getFullYear()).toBe(2023);
    expect(date?.getMonth()).toBe(5);
    expect(date?.getDate()).toBe(1);
  });

  it("Ci-en 형식(YYYY-MM-DD HH:mm)을 그대로", () => {
    const date = parsePublishDate("2024-01-15 18:00");
    expect(date?.getDate()).toBe(15);
    expect(date?.getHours()).toBe(18);
  });
});
