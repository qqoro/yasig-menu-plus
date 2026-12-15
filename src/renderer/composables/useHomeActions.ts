import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { ipcErrorMessage } from "../lib/ipc-error";
import { createLogger } from "../lib/logger";
import { useAddExcludedExecutable } from "./useExcludedExecutables";
import { useOpenOriginalSite } from "./useGameDetail";
import { useOpenFolder, usePlayGame } from "./useGames";
import { useDeleteGames } from "./useDuplicates";
import { usePermanentDelete } from "./usePermanentDelete";
import { usePlayGameWithCheat } from "./useCheat";
import type { GameItem } from "../types";
import type { SearchState } from "./useSearch";

const log = createLogger("HomeActions");

interface UseHomeActionsOptions {
  searchState: SearchState;
}

export function useHomeActions({ searchState }: UseHomeActionsOptions) {
  const addExcludedExecutable = useAddExcludedExecutable();
  const playGameMutation = usePlayGame();
  const openFolderMutation = useOpenFolder();
  const openOriginalSite = useOpenOriginalSite();
  const deleteGamesMutation = useDeleteGames();
  const { permanentDelete } = usePermanentDelete();
  const cheatPlayMutation = usePlayGameWithCheat();

  // 치트 모드 실행 중 여부
  const isPlayingCheat = computed(() => cheatPlayMutation.isPending.value);

  // 게임 상세 다이얼로그 상태
  const showGameDetail = ref(false);
  const selectedGamePath = ref<string | null>(null);

  // 게임 오버뷰 다이얼로그 상태
  const overviewOpen = ref(false);
  const overviewGamePath = ref<string>("");

  // 게임 삭제 상태
  const deleteTargetGame = ref<GameItem | null>(null);
  const showDeleteConfirm = ref(false);

  /**
   * 게임 실행 핸들러
   */
  async function handlePlayGame(game: GameItem): Promise<void> {
    // 연타 시 두 번째 요청은 "이미 실행 중" 오류 토스트만 띄우므로 보내지 않는다
    if (
      playGameMutation.isPending.value &&
      playGameMutation.variables.value === game.path
    ) {
      return;
    }
    try {
      const executablePath = await playGameMutation.mutateAsync(game.path);
      const fileName = executablePath.split(/[/\\]/).pop() || executablePath;

      toast.success(`${game.title} 실행했습니다.`, {
        description: fileName,
        action: {
          label: "제외 목록에 추가",
          onClick: async () => {
            try {
              await addExcludedExecutable.mutateAsync(fileName);
              toast.success(
                `"${fileName}"이(가) 실행 제외 목록에 추가되었습니다.`,
              );
            } catch {
              toast.error("실행 제외 목록 추가에 실패했습니다.");
            }
          },
        },
      });
    } catch (err) {
      log.error("게임 실행 실패:", err);
      toast.error(ipcErrorMessage(err) || "게임 실행에 실패했습니다.");
    }
  }

  /**
   * 치트 모드로 게임 실행 핸들러
   */
  async function handlePlayGameWithCheat(game: GameItem): Promise<void> {
    if (
      cheatPlayMutation.isPending.value &&
      cheatPlayMutation.variables.value === game.path
    ) {
      return;
    }
    try {
      const { executablePath } = await cheatPlayMutation.mutateAsync(game.path);
      const fileName = executablePath.split(/[/\\]/).pop() || executablePath;

      toast.success(`치트 모드로 ${game.title} 실행했습니다.`, {
        description: fileName,
        action: {
          label: "제외 목록에 추가",
          onClick: async () => {
            try {
              await addExcludedExecutable.mutateAsync(fileName);
              toast.success(
                `"${fileName}"이(가) 실행 제외 목록에 추가되었습니다.`,
              );
            } catch {
              toast.error("실행 제외 목록 추가에 실패했습니다.");
            }
          },
        },
      });
    } catch {
      // composable에서 에러 처리
    }
  }

  /**
   * 폴더 열기 핸들러
   */
  async function handleOpenFolder(game: GameItem): Promise<void> {
    try {
      await openFolderMutation.mutateAsync(game.path);
      toast.success("폴더를 열었습니다.");
    } catch (err) {
      log.error("폴더 열기 실패:", err);
      toast.error(
        err instanceof Error ? err.message : "폴더 열기에 실패했습니다.",
      );
    }
  }

  /**
   * 즐겨찾기 토글 핸들러
   */
  async function handleToggleFavorite(game: GameItem): Promise<void> {
    try {
      const result = await searchState.toggleFavorite(game.path);
      toast.success(
        result.value
          ? "즐겨찾기에 추가했습니다."
          : "즐겨찾기에서 제거했습니다.",
      );
    } catch (err) {
      log.error("즐겨찾기 토글 실패:", err);
      toast.error(
        err instanceof Error ? err.message : "즐겨찾기 토글에 실패했습니다.",
      );
    }
  }

  /**
   * 숨김 토글 핸들러
   */
  async function handleToggleHidden(game: GameItem): Promise<void> {
    try {
      const result = await searchState.toggleHidden(game.path);
      toast.success(
        result.value ? "게임을 숨겼습니다." : "숨김을 해제했습니다.",
      );
    } catch (err) {
      log.error("숨김 토글 실패:", err);
      toast.error(
        err instanceof Error ? err.message : "숨김 토글에 실패했습니다.",
      );
    }
  }

  /**
   * 클리어 토글 핸들러
   */
  async function handleToggleClear(game: GameItem): Promise<void> {
    try {
      const result = await searchState.toggleClear(game.path);
      toast.success(
        result.value ? "클리어로 표시했습니다." : "클리어를 취소했습니다.",
      );
    } catch (err) {
      log.error("클리어 토글 실패:", err);
      toast.error(
        err instanceof Error ? err.message : "클리어 토글에 실패했습니다.",
      );
    }
  }

  /**
   * 게임 삭제 요청 핸들러 (확인 다이얼로그 표시)
   */
  function handleDeleteRequest(game: GameItem): void {
    deleteTargetGame.value = game;
    showDeleteConfirm.value = true;
  }

  /**
   * 게임 삭제 확정 핸들러
   */
  async function handleDeleteConfirm(): Promise<void> {
    if (!deleteTargetGame.value) return;
    const path = deleteTargetGame.value.path;
    deleteTargetGame.value = null;

    try {
      await deleteGamesMutation.mutateAsync({
        paths: [path],
        permanent: permanentDelete.value,
      });
    } catch (err) {
      log.error("게임 삭제 실패:", err);
    }
  }

  /**
   * 원본 사이트 열기 핸들러
   */
  async function handleOpenOriginalSite(game: GameItem): Promise<void> {
    try {
      await openOriginalSite.mutateAsync(game.path);
    } catch (err) {
      log.error("원본 사이트 열기 실패:", err);
      toast.error(
        err instanceof Error ? err.message : "원본 사이트 열기에 실패했습니다.",
      );
    }
  }

  /**
   * 게임 상세 보기 핸들러
   */
  function handleShowDetail(game: GameItem): void {
    selectedGamePath.value = game.path;
    showGameDetail.value = true;
  }

  /**
   * 게임 더블클릭 핸들러 (게임 오버뷰 다이얼로그)
   */
  function handleGameDoubleClick(game: GameItem): void {
    overviewGamePath.value = game.path;
    overviewOpen.value = true;
  }

  return {
    // 상태
    showGameDetail,
    selectedGamePath,
    overviewOpen,
    overviewGamePath,
    deleteTargetGame,
    showDeleteConfirm,
    isPlayingCheat,
    // 핸들러
    handlePlayGame,
    handlePlayGameWithCheat,
    handleOpenFolder,
    handleToggleFavorite,
    handleToggleHidden,
    handleToggleClear,
    handleDeleteRequest,
    handleDeleteConfirm,
    handleOpenOriginalSite,
    handleShowDetail,
    handleGameDoubleClick,
  };
}
