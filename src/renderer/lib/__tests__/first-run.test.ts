import { describe, expect, it } from "vitest";
import { shouldShowFirstRun } from "../first-run";

const base = {
  pathCount: 1 as number | undefined,
  scannedPathCount: 0,
  libraryTotalCount: 0 as number | undefined,
  isSyncing: false,
  syncStarted: false,
};

describe("shouldShowFirstRun — 첫 화면 표시 조건", () => {
  it("경로가 없으면 게임 수를 몰라도 보인다", () => {
    expect(
      shouldShowFirstRun({
        ...base,
        pathCount: 0,
        libraryTotalCount: undefined,
      }),
    ).toBe(true);
  });

  it("경로는 있지만 스캔 기록도 게임도 없으면 보인다", () => {
    expect(shouldShowFirstRun({ ...base, pathCount: 2 })).toBe(true);
  });

  it("동기화가 시작되면 바로 홈으로 넘어간다", () => {
    expect(shouldShowFirstRun({ ...base, pathCount: 2, isSyncing: true })).toBe(
      false,
    );
  });

  it("스캔한 폴더에 게임이 0개여도 첫 화면에 갇히지 않는다", () => {
    expect(shouldShowFirstRun({ ...base, scannedPathCount: 1 })).toBe(false);
  });

  it("스캔 기록이 비었어도 게임이 있는 기존 사용자에게는 안 보인다", () => {
    expect(shouldShowFirstRun({ ...base, libraryTotalCount: 120 })).toBe(false);
  });

  it("경로 목록을 불러오는 중에는 기존 사용자에게 깜빡이지 않도록 보이지 않는다", () => {
    expect(
      shouldShowFirstRun({
        ...base,
        pathCount: undefined,
        libraryTotalCount: 0,
      }),
    ).toBe(false);
  });

  it("이번 실행에서 동기화를 시작했으면 끝난 직후 캐시가 옛 값이어도 다시 보이지 않는다", () => {
    expect(shouldShowFirstRun({ ...base, syncStarted: true })).toBe(false);
  });

  it("동기화를 시작했어도 경로를 모두 지우면 다시 보인다", () => {
    expect(
      shouldShowFirstRun({ ...base, pathCount: 0, syncStarted: true }),
    ).toBe(true);
  });

  it("게임 수를 불러오는 중에는 깜빡이지 않도록 보이지 않는다", () => {
    expect(shouldShowFirstRun({ ...base, libraryTotalCount: undefined })).toBe(
      false,
    );
  });
});
