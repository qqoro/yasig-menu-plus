import { toast } from "vue-sonner";
import { buildLaunchToast, type LaunchToastInput } from "../lib/launch-toast";
import { useAddExcludedExecutable } from "./useExcludedExecutables";

/**
 * 게임 실행 성공 토스트 (실행 파일을 제외 목록에 넣는 버튼 포함)
 */
export function useLaunchToast() {
  const addExcludedExecutable = useAddExcludedExecutable();

  return function showLaunchToast(input: LaunchToastInput): void {
    const { message, description, fileName } = buildLaunchToast(input);
    toast.success(message, {
      description,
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
  };
}
