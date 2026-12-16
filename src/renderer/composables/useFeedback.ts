import { useMutation } from "@tanstack/vue-query";
import type { IpcRendererEventMap } from "@main/events";
import { invoke } from "../lib/ipc";

export type FeedbackPayload = IpcRendererEventMap["submitFeedback"];

/** 반응형 값이 섞여 들어와도 structured clone 가능한 평범한 객체로 만든다 (CLAUDE.md IPC 규칙) */
export function toFeedbackPayload(input: FeedbackPayload): FeedbackPayload {
  return {
    kind: input.kind,
    content: input.content,
    email: input.email,
    attachDebug: input.attachDebug,
    includeDb: input.includeDb,
  };
}

export function useSubmitFeedback() {
  return useMutation({
    mutationFn: (input: FeedbackPayload) =>
      invoke("submitFeedback", toFeedbackPayload(input)),
  });
}
