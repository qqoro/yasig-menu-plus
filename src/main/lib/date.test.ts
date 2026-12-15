import { describe, expect, it } from "vitest";
import { formatLocalDate, parseDbDate } from "./date.js";

describe("parseDbDate", () => {
  it("SQLite CURRENT_TIMESTAMP 문자열은 UTC로 해석해야 한다", () => {
    expect(parseDbDate("2024-06-01 15:30:00")?.toISOString()).toBe(
      "2024-06-01T15:30:00.000Z",
    );
  });

  it("epoch ms 정수와 Date는 그대로 받아야 한다", () => {
    const ms = Date.UTC(2024, 5, 1, 15, 30);
    expect(parseDbDate(ms)?.getTime()).toBe(ms);
    expect(parseDbDate(new Date(ms))?.getTime()).toBe(ms);
  });

  it("빈 값과 해석할 수 없는 값은 null이어야 한다", () => {
    expect(parseDbDate(null)).toBeNull();
    expect(parseDbDate(undefined)).toBeNull();
    expect(parseDbDate("")).toBeNull();
    expect(parseDbDate("not a date")).toBeNull();
    expect(parseDbDate(true)).toBeNull();
  });
});

describe("formatLocalDate", () => {
  it("로컬 자정을 같은 날짜로 표시해야 한다", () => {
    expect(formatLocalDate(new Date(2023, 5, 1))).toBe("2023-06-01");
    expect(formatLocalDate(new Date(2024, 0, 1, 0, 0, 0))).toBe("2024-01-01");
  });
});
