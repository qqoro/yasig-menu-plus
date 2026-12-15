import type { QueryClient } from "@tanstack/vue-query";
import { queryKeys } from "../queryKeys";

/** 게임 데이터가 바뀌면 함께 낡는 집계 캐시 (대시보드 통계·중복 그룹·검색 자동완성 후보) */
export function invalidateGameAggregates(
  queryClient: Pick<QueryClient, "invalidateQueries">,
): void {
  queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
  queryClient.invalidateQueries({ queryKey: queryKeys.duplicates.all });
  queryClient.invalidateQueries({ queryKey: queryKeys.autocomplete.all });
}

/** 이미지 파일 경로가 일괄로 바뀐 뒤 (WebP 변환·썸네일 가져오기) 옛 경로를 그리는 캐시 */
export function invalidateGameImagePaths(
  queryClient: Pick<QueryClient, "invalidateQueries">,
): void {
  queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
  queryClient.invalidateQueries({ queryKey: queryKeys.gameDetailAll });
  queryClient.invalidateQueries({ queryKey: queryKeys.gameImagesAll });
  queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
  queryClient.invalidateQueries({ queryKey: queryKeys.duplicates.all });
}
