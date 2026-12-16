/**
 * 이미지 WebP 변환 관련 Composable
 * Vue Query 기반 기존 이미지 일괄 변환
 */

import { useMutation, useQueryClient } from "@tanstack/vue-query";
import { invalidateGameImagePaths } from "../lib/query-invalidation";
import { invoke } from "../lib/ipc";

/**
 * 변환 결과 타입
 */
export interface ConvertResult {
  total: number;
  converted: number;
  failed: number;
  freedBytes: number;
}

/**
 * 기존 이미지 WebP 변환 Mutation
 */
export function useConvertImagesToWebp() {
  const queryClient = useQueryClient();
  return useMutation<ConvertResult, Error, void>({
    mutationFn: async () => {
      const result = await invoke("convertImagesToWebp");
      return result;
    },
    // 원본을 지우고 DB 경로를 .webp로 바꾸므로, 중간에 실패해도 이미 바뀐 경로가 있다
    onSettled: () => invalidateGameImagePaths(queryClient),
  });
}
