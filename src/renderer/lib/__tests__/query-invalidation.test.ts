import { describe, expect, it, vi } from "vitest";
import { queryKeys } from "../../queryKeys";
import {
  invalidateGameAggregates,
  invalidateGameImagePaths,
} from "../query-invalidation";

function invalidatedKeys(run: (client: { invalidateQueries: never }) => void) {
  const invalidateQueries = vi.fn();
  run({ invalidateQueries } as never);
  return invalidateQueries.mock.calls.map(([filter]) => filter.queryKey);
}

describe("invalidateGameAggregates", () => {
  it("대시보드·중복·자동완성 캐시를 무효화", () => {
    expect(invalidatedKeys(invalidateGameAggregates)).toEqual([
      queryKeys.dashboard.all,
      queryKeys.duplicates.all,
      queryKeys.autocomplete.all,
    ]);
  });
});

describe("invalidateGameImagePaths", () => {
  it("이미지 경로를 그리는 목록·상세·이미지·대시보드·중복 캐시를 무효화", () => {
    expect(invalidatedKeys(invalidateGameImagePaths)).toEqual([
      queryKeys.games.all,
      queryKeys.gameDetailAll,
      queryKeys.gameImagesAll,
      queryKeys.dashboard.all,
      queryKeys.duplicates.all,
    ]);
  });
});
