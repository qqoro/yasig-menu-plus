// "다시 보지 않기" 기록은 렌더러가 남긴다. 여기서 남기면 화면이 준비되기 전에 보낸 알림이 사라져도 기록된다

import { getEnableNonGameContent, getSetting } from "../store.js";
import { broadcast } from "../utils/broadcast.js";

export async function notifyNonGameContentSkipped(
  count: number,
): Promise<void> {
  if (count <= 0) return;
  if (await getEnableNonGameContent()) return;
  if ((await getSetting("nonGameContentHintDismissed")) === true) return;

  broadcast("nonGameContentSkipped", { count });
}
