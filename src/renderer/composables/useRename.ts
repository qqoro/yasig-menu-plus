/**
 * 파일명 리네임 Composable
 *
 * - 리네임 미리보기 Mutation
 * - 리네임 실행 Mutation
 */

import { useMutation, useQueryClient } from "@tanstack/vue-query";
import { toast } from "vue-sonner";
import type {
  RenameExecuteItem,
  RenameFailure,
  RenamePreviewItem,
} from "@main/events";
import { queryKeys } from "../queryKeys";
import { invoke } from "../lib/ipc";

export type { RenameExecuteItem, RenameFailure, RenamePreviewItem };

/**
 * 리네임 미리보기 Mutation
 * (useQuery 대신 useMutation — 템플릿 입력 후 수동 실행)
 */
export function usePreviewRename() {
  return useMutation({
    mutationFn: async (template: string): Promise<RenamePreviewItem[]> => {
      const result = await invoke("previewRename", { template });
      return result.items;
    },
  });
}

/** 실행 결과 토스트 문구 (건너뜀은 덮어쓰기 방지, 실패는 그 외 오류) */
export function renameResultMessage(
  successCount: number,
  failures: RenameFailure[],
): { title: string; description: string } | null {
  if (failures.length === 0) return null;
  const skipped = failures.filter((f) => f.reason === "exists").length;
  const failed = failures.length - skipped;
  const parts = [`${successCount}개 변경`];
  if (skipped > 0) parts.push(`${skipped}개 건너뜀`);
  if (failed > 0) parts.push(`${failed}개 실패`);
  return {
    title: parts.join(", "),
    description:
      skipped > 0
        ? "같은 이름의 파일이 있어 덮어쓰지 않았습니다. 목록에서 사유를 확인하세요."
        : "목록에서 사유를 확인하세요.",
  };
}

/**
 * 리네임 실행 Mutation
 */
export function useExecuteRename() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (items: RenameExecuteItem[]) => {
      return await invoke("executeRename", { items });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.rename.all });
      const message = renameResultMessage(data.successCount, data.failures);
      if (message) {
        toast.warning(message.title, { description: message.description });
      } else {
        toast.success(`${data.successCount}개 파일명 변경 완료`);
      }
    },
    onError: (error) => {
      toast.error(`파일명 변경 실패: ${error}`);
    },
  });
}
