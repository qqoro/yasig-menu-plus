import { describe, expect, it } from "vitest";
import { reactive } from "vue";
import { toFeedbackPayload, type FeedbackPayload } from "../useFeedback";

describe("toFeedbackPayload", () => {
  it("반응형 폼 상태로 만들어도 structured clone 가능한 객체를 돌려준다", () => {
    const form = reactive<FeedbackPayload>({
      kind: "bug",
      content: "본문",
      email: "a@b.co",
      attachDebug: true,
      includeDb: false,
    });

    const payload = toFeedbackPayload(form);

    expect(() => structuredClone(payload)).not.toThrow();
    expect(payload).toEqual({
      kind: "bug",
      content: "본문",
      email: "a@b.co",
      attachDebug: true,
      includeDb: false,
    });
  });
});
