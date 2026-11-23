<script setup lang="ts">
import { Check, FolderPlus, RefreshCw, X } from "lucide-vue-next";
import { computed } from "vue";
import { toast } from "vue-sonner";
import logoUrl from "@/assets/logo.png";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Checkbox } from "./ui/checkbox";
import { useSelectFolder } from "../composables/useAllInOneRefresh";
import {
  useAllSettings,
  useUpdateSettings,
} from "../composables/useAllSettings";
import {
  useAddLibraryPath,
  useLibraryPaths,
  useRemoveLibraryPath,
} from "../composables/useSettings";
import { createLogger } from "../lib/logger";

defineProps<{
  isSyncing?: boolean;
}>();

const emit = defineEmits<{
  (e: "sync"): void;
}>();

const log = createLogger("FirstRunSetup");

const { data: libraryPaths } = useLibraryPaths();
const selectFolderMutation = useSelectFolder();
const addLibraryPathMutation = useAddLibraryPath();
const removeLibraryPathMutation = useRemoveLibraryPath();

const paths = computed(() => libraryPaths.value ?? []);
const hasPaths = computed(() => paths.value.length > 0);

const { data: settings } = useAllSettings();
const updateSettingsMutation = useUpdateSettings();
const includeNonGame = computed(
  () => settings.value?.enableNonGameContent ?? false,
);
function setIncludeNonGame(value: boolean | "indeterminate"): void {
  updateSettingsMutation.mutate({ enableNonGameContent: value === true });
}

function isDuplicatePath(newPath: string): boolean {
  return paths.value.some((p) => p.toLowerCase() === newPath.toLowerCase());
}

async function handleAddFolder(): Promise<void> {
  try {
    const filePaths = await selectFolderMutation.mutateAsync();
    const selectedPath = filePaths?.[0];
    if (!selectedPath) return;

    if (isDuplicatePath(selectedPath)) {
      toast.warning("이미 추가된 경로입니다.");
      return;
    }

    addLibraryPathMutation.mutate(selectedPath, {
      onError: (err) => {
        const message =
          err instanceof Error ? err.message : "경로 추가에 실패했습니다.";
        toast.error(message);
      },
    });
  } catch (err) {
    log.error("폴더 선택 오류:", err);
  }
}

function handleRemoveFolder(path: string): void {
  removeLibraryPathMutation.mutate(path, {
    onError: (err) => {
      const message =
        err instanceof Error ? err.message : "경로 제거에 실패했습니다.";
      toast.error(message);
    },
  });
}
</script>

<template>
  <div class="flex w-full max-w-xl flex-col gap-5">
    <div class="flex items-center gap-3">
      <img :src="logoUrl" alt="" class="size-10" />
      <div class="flex flex-col gap-0.5">
        <h2 class="text-lg font-semibold">야식메뉴판 Plus 시작하기</h2>
        <p class="text-muted-foreground text-sm">
          게임 폴더를 알려주시면 나머지는 자동으로 정리해요.
        </p>
      </div>
    </div>

    <Card class="gap-0 py-0">
      <div class="flex gap-3.5 p-5">
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold"
          :class="
            hasPaths ? 'bg-primary text-primary-foreground border-primary' : ''
          "
        >
          <Check v-if="hasPaths" :size="14" />
          <template v-else>1</template>
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-3">
          <div class="flex flex-col gap-0.5">
            <span class="text-sm font-semibold">게임 폴더 설정</span>
            <span class="text-muted-foreground text-xs">
              게임이 들어 있는 폴더를 골라주세요. 여러 개도 괜찮아요.
            </span>
          </div>

          <ul v-if="hasPaths" class="flex flex-col rounded-md border">
            <li
              v-for="path in paths"
              :key="path"
              class="flex items-center gap-2 border-b py-1.5 pr-1.5 pl-3 last:border-b-0"
            >
              <span class="min-w-0 flex-1 truncate font-mono text-sm">
                {{ path }}
              </span>
              <Button
                variant="ghost"
                size="icon"
                class="size-7"
                :title="`${path} 제거`"
                @click="handleRemoveFolder(path)"
              >
                <X :size="14" />
              </Button>
            </li>
          </ul>

          <div>
            <Button
              variant="outline"
              :disabled="selectFolderMutation.isPending.value"
              @click="handleAddFolder"
            >
              <FolderPlus :size="16" />
              폴더 추가
            </Button>
          </div>

          <label class="flex cursor-pointer items-start gap-2.5">
            <Checkbox
              class="mt-0.5"
              :model-value="includeNonGame"
              @update:model-value="setIncludeNonGame"
            />
            <span class="flex flex-col gap-0.5">
              <span class="text-sm font-medium">
                영상·음성 작품도 함께 정리하기
              </span>
              <span class="text-muted-foreground text-xs">
                폴더 이름에 RJ 같은 작품 코드가 있을 때만 해당돼요
              </span>
            </span>
          </label>
        </div>
      </div>

      <div class="flex items-center gap-3.5 border-t p-5">
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold"
          :class="{ 'opacity-50': !hasPaths }"
        >
          2
        </span>
        <div
          class="flex flex-1 flex-col gap-0.5"
          :class="{ 'opacity-50': !hasPaths }"
        >
          <span class="text-sm font-semibold">정리 시작</span>
          <span class="text-muted-foreground text-xs">
            폴더에서 게임을 찾고 썸네일·정보를 모아요
          </span>
        </div>
        <Button :disabled="!hasPaths || isSyncing" @click="emit('sync')">
          <RefreshCw :size="16" />
          동기화
        </Button>
      </div>
    </Card>

    <div class="flex justify-between text-sm">
      <RouterLink
        to="/settings"
        class="text-muted-foreground hover:text-foreground underline underline-offset-4"
      >
        설정 열기
      </RouterLink>
      <RouterLink
        to="/help#getting-started"
        class="text-muted-foreground hover:text-foreground underline underline-offset-4"
      >
        도움말 보기
      </RouterLink>
    </div>
  </div>
</template>
