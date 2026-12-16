/**
 * 치트 플러그인 관련 Composable
 *
 * - RPG Maker 게임 감지 (MV/MZ)
 * - 치트 모드로 게임 실행
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/vue-query";
import { computed, type Ref } from "vue";
import { toast } from "vue-sonner";
import { ipcErrorMessage } from "../lib/ipc-error";
import { queryKeys } from "../queryKeys";
import { useLaunchToast } from "./useLaunchToast";
import { invoke } from "../lib/ipc";

interface RpgMakerDetection {
  isRpgMaker: boolean;
  version: "mv" | "mz" | null;
}

/**
 * RPG Maker 게임 감지 Query
 */
export function useDetectRpgMaker(gamePath: Ref<string>) {
  return useQuery({
    queryKey: computed(() => [...queryKeys.cheat.detection(gamePath.value)]),
    queryFn: async (): Promise<RpgMakerDetection> => {
      return await invoke("detectRpgMaker", {
        path: gamePath.value,
      });
    },
    enabled: computed(() => !!gamePath.value),
    staleTime: 0,
  });
}

/**
 * 치트 모드로 게임 실행 Mutation
 */
export function usePlayGameWithCheat() {
  const queryClient = useQueryClient();
  const showLaunchToast = useLaunchToast();

  return useMutation({
    mutationFn: async ({
      path,
    }: {
      path: string;
      title?: string;
    }): Promise<{ executablePath: string }> => {
      return await invoke("playGameWithCheat", { path });
    },
    onSuccess: ({ executablePath }, { title }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
      showLaunchToast({ executablePath, title, cheat: true });
    },
    onError: (error: Error) => {
      toast.error(ipcErrorMessage(error) || "치트 모드 실행에 실패했습니다.");
    },
  });
}
