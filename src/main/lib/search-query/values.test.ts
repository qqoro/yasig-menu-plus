import { describe, expect, it } from "vitest";
import {
  parseCount,
  parseDatePeriod,
  parseDuration,
  parseRating,
  parseSize,
  type ValueResult,
} from "./values.js";

function expectNumber(
  result: ValueResult<{ value: number; step: number }>,
  value: number,
  step: number,
) {
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.value).toBeCloseTo(value, 6);
  expect(result.value.step).toBeCloseTo(step, 6);
}

describe("parseCount", () => {
  it.each([
    ["10k", 10000, 1000],
    ["10K", 10000, 1000],
    ["1.5m", 1500000, 100000],
    ["12345", 12345, 1],
    ["1,000", 1000, 1],
  ])("%s", (raw, value, step) => {
    expectNumber(parseCount(raw), value, step);
  });

  it("1. 은 incomplete", () => {
    expect(parseCount("1.")).toEqual({ ok: false, reason: "incomplete" });
  });

  it.each(["abc", "10x", "", "10constructor"])("%s 은 invalid", (raw) => {
    expect(parseCount(raw)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("parseRating", () => {
  it.each([
    ["4.5", 4.5, 0.1],
    ["4", 4, 1],
    ["4.71", 4.71, 0.01],
  ])("%s", (raw, value, step) => {
    expectNumber(parseRating(raw), value, step);
  });

  it("4. 은 incomplete", () => {
    expect(parseRating("4.")).toEqual({ ok: false, reason: "incomplete" });
  });

  it("high 는 invalid", () => {
    expect(parseRating("high")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("parseDuration", () => {
  it.each([
    ["2h", 7200, 3600],
    ["30m", 1800, 60],
    ["1.5h", 5400, 360],
    ["2", 7200, 3600],
  ])("%s", (raw, value, step) => {
    expectNumber(parseDuration(raw), value, step);
  });

  it("2x 는 invalid", () => {
    expect(parseDuration("2x")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("parseSize", () => {
  it.each([
    ["1GB", 1073741824, 1073741824],
    ["1gb", 1073741824, 1073741824],
    ["500mb", 524288000, 1048576],
    ["2", 2097152, 1048576],
  ])("%s", (raw, value, step) => {
    expectNumber(parseSize(raw), value, step);
  });

  it("1tb", () => {
    expectNumber(parseSize("1tb"), 1024 ** 4, 1024 ** 4);
  });

  it("1t 는 incomplete", () => {
    expect(parseSize("1t")).toEqual({ ok: false, reason: "incomplete" });
  });

  it("1g 는 incomplete", () => {
    expect(parseSize("1g")).toEqual({ ok: false, reason: "incomplete" });
  });

  it("2XB 는 invalid", () => {
    expect(parseSize("2XB")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("parseDatePeriod", () => {
  it("연", () => {
    expect(parseDatePeriod("2023")).toEqual({
      ok: true,
      value: {
        start: new Date(2023, 0, 1).getTime(),
        end: new Date(2024, 0, 1).getTime(),
      },
    });
  });

  it("연-월", () => {
    expect(parseDatePeriod("2023-06")).toEqual({
      ok: true,
      value: {
        start: new Date(2023, 5, 1).getTime(),
        end: new Date(2023, 6, 1).getTime(),
      },
    });
  });

  it("연-월-일", () => {
    expect(parseDatePeriod("2023-06-15")).toEqual({
      ok: true,
      value: {
        start: new Date(2023, 5, 15).getTime(),
        end: new Date(2023, 5, 16).getTime(),
      },
    });
  });

  it.each(["202", "2023-", "2023-0", "2023-06-", "2023-06-0", "2023-6-"])(
    "%s 은 incomplete",
    (raw) => {
      expect(parseDatePeriod(raw)).toEqual({
        ok: false,
        reason: "incomplete",
      });
    },
  );

  it.each([
    ["2023-6", new Date(2023, 5, 1), new Date(2023, 6, 1)],
    ["2023-6-5", new Date(2023, 5, 5), new Date(2023, 5, 6)],
    ["2023-06-5", new Date(2023, 5, 5), new Date(2023, 5, 6)],
    ["2023-6-15", new Date(2023, 5, 15), new Date(2023, 5, 16)],
  ])("한 자리 월·일 %s", (raw, start, end) => {
    expect(parseDatePeriod(raw)).toEqual({
      ok: true,
      value: { start: start.getTime(), end: end.getTime() },
    });
  });

  it.each(["2023-13", "2023-02-30", "20x3", "2023-00", "2023-123"])(
    "%s 은 invalid",
    (raw) => {
      expect(parseDatePeriod(raw)).toEqual({ ok: false, reason: "invalid" });
    },
  );
});
