import {
  parseSearch,
  quoteText,
  serializeConditions,
} from "@main/lib/search-query";
import { type ComputedRef, type Ref } from "vue";
import { toast } from "vue-sonner";
import { createLogger } from "../lib/logger";
import { useRandomGameMutation } from "./useGames";
import type { SearchQuery } from "../types";

const log = createLogger("RandomSelect");

interface UseRandomSelectOptions {
  activeLibraryPaths: ComputedRef<string[]>;
  searchQuery: Ref<string>;
  filters: ComputedRef<Required<SearchQuery["filters"]>>;
  sortBy: ComputedRef<SearchQuery["sortBy"]>;
  sortOrder: ComputedRef<SearchQuery["sortOrder"]>;
}

export function useRandomSelect({
  activeLibraryPaths,
  searchQuery,
  filters,
  sortBy,
  sortOrder,
}: UseRandomSelectOptions) {
  const randomGameMutation = useRandomGameMutation();

  /**
   * 랜덤 선택 핸들러
   */
  async function handleRandomSelect(): Promise<void> {
    if (!activeLibraryPaths.value || activeLibraryPaths.value.length === 0) {
      toast.warning("라이브러리 경로가 없습니다.");
      return;
    }

    try {
      // 텍스트 단어는 빼고 조건 단어만 유지한다
      const conditions = serializeConditions(
        parseSearch(searchQuery.value).tree,
      );

      // 배열 필터는 reactive proxy 그대로면 IPC 직렬화(structuredClone)에서 실패하므로 일반 배열로 복사
      const plainFilters = Object.fromEntries(
        Object.entries(filters.value).map(([key, value]) => [
          key,
          Array.isArray(value) ? [...value] : value,
        ]),
      ) as Required<SearchQuery["filters"]>;

      const result = await randomGameMutation.mutateAsync({
        sourcePaths: activeLibraryPaths.value,
        searchQuery: {
          query: conditions || undefined,
          filters: plainFilters,
          sortBy: sortBy.value,
          sortOrder: sortOrder.value,
        },
      });

      if (!result.game) {
        toast.warning("랜덤 선택할 게임이 없습니다.");
        return;
      }

      const randomGame = result.game;

      // 번역제목 > 제목 > 원본이름 순서로 검색어 구성
      const newTitle = (
        randomGame.translatedTitle ||
        randomGame.title ||
        randomGame.originalTitle
      ).trim();
      searchQuery.value = [conditions, quoteText(newTitle)]
        .filter(Boolean)
        .join(" ");

      toast.success(`${randomGame.title}을(를) 선택했습니다.`);
    } catch (err) {
      log.error("랜덤 선택 오류:", err);
      toast.error("랜덤 선택에 실패했습니다.");
    }
  }

  return {
    handleRandomSelect,
  };
}
