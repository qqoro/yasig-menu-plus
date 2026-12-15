import { describe, expect, it, vi } from "vitest";

vi.mock("vue-sonner", () => ({ toast: {} }));

import { renameResultMessage } from "./useRename";

describe("renameResultMessage", () => {
  it("실패가 없으면 null", () => {
    expect(renameResultMessage(3, [])).toBeNull();
  });

  it("같은 이름 때문에 건너뛴 항목은 건너뜀으로 안내", () => {
    expect(
      renameResultMessage(1, [{ path: "a", reason: "exists", message: "" }]),
    ).toEqual({
      title: "1개 변경, 1개 건너뜀",
      description:
        "같은 이름의 파일이 있어 덮어쓰지 않았습니다. 목록에서 사유를 확인하세요.",
    });
  });

  it("그 외 오류는 실패로 따로 셈", () => {
    expect(
      renameResultMessage(0, [
        { path: "a", reason: "exists", message: "" },
        { path: "b", reason: "error", message: "EBUSY" },
      ])?.title,
    ).toBe("0개 변경, 1개 건너뜀, 1개 실패");
    expect(
      renameResultMessage(2, [
        { path: "b", reason: "error", message: "EBUSY" },
      ]),
    ).toEqual({
      title: "2개 변경, 1개 실패",
      description: "목록에서 사유를 확인하세요.",
    });
  });
});
