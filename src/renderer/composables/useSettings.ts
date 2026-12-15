/**
 * 설정 관리 Composable
 * 라이브러리 경로를 관리 (main의 DB library_paths 테이블)
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { ipcErrorMessage } from "../lib/ipc-error";
import { queryKeys } from "../queryKeys";

/**
 * 라이브러리 경로 목록 조회
 */
export function useLibraryPaths() {
  return useQuery({
    queryKey: queryKeys.libraryPaths.all,
    queryFn: async () => {
      const result = await window.api.invoke("getLibraryPaths");
      return result.paths;
    },
  });
}

/**
 * 라이브러리 경로 추가
 */
export function useAddLibraryPath() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      try {
        return await window.api.invoke("addLibraryPath", { path });
      } catch (error) {
        // 겹치는 경로·상대 경로 거부 사유를 토스트에 그대로 보여 주기 위해
        throw new Error(ipcErrorMessage(error));
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.libraryPaths.all });
    },
  });
}

/**
 * 라이브러리 경로 제거
 */
export function useRemoveLibraryPath() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      return await window.api.invoke("removeLibraryPath", { path });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.libraryPaths.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
    },
  });
}

/**
 * 비활성화된 라이브러리 경로 목록 조회
 */
export function useDisabledLibraryPaths() {
  return useQuery({
    queryKey: queryKeys.disabledLibraryPaths.all,
    queryFn: async () => {
      const result = await window.api.invoke("getDisabledLibraryPaths");
      return result.paths as string[];
    },
  });
}

/**
 * 라이브러리 경로 표시 토글
 */
export function useToggleLibraryPathVisibility() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      return await window.api.invoke("toggleLibraryPathVisibility", { path });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.disabledLibraryPaths.all,
      });
      // 게임 목록도 무효화 (sourcePaths 변경)
      queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
    },
  });
}

/**
 * 모든 라이브러리 경로 일괄 활성화/비활성화
 * @param enabled true=모두 활성화, false=모두 비활성화
 */
export function useSetAllLibraryPathsVisibility() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (enabled: boolean) => {
      return await window.api.invoke("setAllLibraryPathsDisabled", { enabled });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.disabledLibraryPaths.all,
      });
      // 게임 목록도 무효화 (sourcePaths 변경)
      queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
    },
  });
}

/**
 * 오프라인 라이브러리 경로 목록 조회
 */
export function useOfflineLibraryPaths() {
  return useQuery({
    queryKey: queryKeys.offlineLibraryPaths.all,
    queryFn: async () => {
      const result = await window.api.invoke("getOfflineLibraryPaths");
      return result.paths as string[];
    },
  });
}

/**
 * 라이브러리 경로 오프라인 토글
 */
export function useToggleLibraryPathOffline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      return await window.api.invoke("toggleLibraryPathOffline", { path });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.offlineLibraryPaths.all,
      });
      // 게임 목록도 무효화 (sourcePaths 변경)
      queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
    },
  });
}
