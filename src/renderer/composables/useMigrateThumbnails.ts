/**
 * 썸네일 마이그레이션 관련 Composable
 * Vue Query 기반 이전 버전 썸네일 가져오기
 */

import { useMutation, useQueryClient } from "@tanstack/vue-query";
import { invalidateGameImagePaths } from "../lib/query-invalidation";
import { invoke } from "../lib/ipc";

/**
 * 마이그레이션 결과 타입
 */
export interface MigrationResult {
  successCount: number;
  skipCount: number;
  failCount: number;
}

/**
 * 썸네일 마이그레이션 Mutation
 */
export function useMigrateThumbnails() {
  const queryClient = useQueryClient();
  return useMutation<MigrationResult, Error, string>({
    mutationFn: async (sourceFolder: string) => {
      const result = await invoke("migrateThumbnails", {
        sourceFolder,
      });
      return result;
    },
    onSettled: () => invalidateGameImagePaths(queryClient),
  });
}
