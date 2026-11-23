import { onScopeDispose } from "vue";
import { useRouter } from "vue-router";
import { toast } from "vue-sonner";
import type { IpcMainEventMap } from "../../main/events.js";
import { useUpdateSettings } from "./useAllSettings";
import { useJobStatus } from "./useJobStatus";

const TOAST_ID = "non-game-content-hint";

export function useNonGameHintListener() {
  const router = useRouter();
  const updateSettings = useUpdateSettings();
  const { isBusy } = useJobStatus();

  // 동기화 중에 온 안내는 진행·완료 토스트에 가려지므로 작업이 끝난 뒤에 띄운다
  let pendingCount: number | null = null;

  function show(count: number) {
    toast.info(`영상·음성 작품 폴더 ${count}개를 건너뛰었어요`, {
      id: TOAST_ID,
      description: "설정에서 '비게임 콘텐츠 인식'을 켜면 함께 정리돼요",
      duration: 10000,
      classes: { title: "break-keep", description: "break-keep" },
      action: {
        label: "설정 열기",
        onClick: () => {
          void router.push({ path: "/settings", query: { focus: "non-game" } });
        },
      },
      cancel: {
        label: "다시 보지 않기",
        onClick: () => {
          updateSettings.mutate({ nonGameContentHintDismissed: true });
        },
      },
    });
  }

  function onSkipped({ count }: IpcMainEventMap["nonGameContentSkipped"]) {
    if (isBusy.value) {
      pendingCount = count;
      return;
    }
    show(count);
  }

  function onJobFinished() {
    if (pendingCount === null) return;
    const count = pendingCount;
    pendingCount = null;
    // 완료 토스트보다 나중에 띄워야 그 위에 보인다
    setTimeout(() => show(count), 0);
  }

  window.api.on("nonGameContentSkipped", onSkipped);
  window.api.on("jobFinished", onJobFinished);
  onScopeDispose(() => {
    window.api.removeListener("nonGameContentSkipped", onSkipped);
    window.api.removeListener("jobFinished", onJobFinished);
  });
}
