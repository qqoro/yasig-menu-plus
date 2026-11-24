import { app } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { readFile, stat, unlink } from "fs/promises";
import { join } from "path";
import { FEEDBACK_ENDPOINT } from "../constants.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import { createLogger } from "../utils/logger.js";
import { wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { buildDebugFilename, writeDebugArchive } from "./debugExport.js";

const log = createLogger("feedback");

export const FEEDBACK_MAX_CONTENT = 3000;
export const FEEDBACK_MAX_EMAIL = 254;
// Worker 한도(45MB)와 같게 맞춘다. 텔레그램 봇 파일 한도는 50MB
export const FEEDBACK_MAX_FILE_BYTES = 45 * 1024 * 1024;
const UPLOAD_TIMEOUT_MS = 120_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Payload = IpcRendererEventMap["submitFeedback"];
type Result = IpcMainEventMap["feedbackSubmitted"];

function appVersion(): string {
  const portable = process.env.PORTABLE_EXECUTABLE_DIR ? " portable" : "";
  return `${app.getVersion()}${portable}`;
}

export async function submitFeedback(payload: Payload): Promise<Result> {
  const content = payload.content.trim();
  const email = payload.email.trim();
  if (content.length === 0 || content.length > FEEDBACK_MAX_CONTENT) {
    throw new Error("본문 길이가 올바르지 않습니다");
  }
  if (
    email !== "" &&
    (email.length > FEEDBACK_MAX_EMAIL || !EMAIL.test(email))
  ) {
    throw new Error("이메일 형식이 올바르지 않습니다");
  }

  const form = new FormData();
  form.set("app", "yasig-menu-plus");
  form.set("kind", payload.kind);
  form.set("content", content);
  form.set("email", email);
  form.set("version", appVersion());

  const archivePath = join(
    app.getPath("temp"),
    `ymp-feedback-${Date.now()}.ymp`,
  );
  try {
    if (payload.attachDebug) {
      await writeDebugArchive(archivePath, payload.includeDb);
      const { size } = await stat(archivePath);
      if (size > FEEDBACK_MAX_FILE_BYTES) {
        return { ok: false, reason: "too-large", size };
      }
      const bytes = await readFile(archivePath);
      form.set("file", new Blob([bytes]), buildDebugFilename());
    }

    let res: Response;
    try {
      res = await fetch(FEEDBACK_ENDPOINT, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
    } catch (error) {
      log.warn("제보 전송 실패 (네트워크):", error);
      return { ok: false, reason: "failed" };
    }

    if (res.ok) {
      const data = (await res.json()) as { id: number };
      log.info(`제보 전송 완료 #${data.id}`);
      return { ok: true, id: data.id };
    }
    log.warn(`제보 전송 실패: HTTP ${res.status} ${await res.text()}`);
    if (res.status === 429) return { ok: false, reason: "rate-limited" };
    if (res.status === 413) return { ok: false, reason: "too-large" };
    return { ok: false, reason: "failed" };
  } finally {
    await unlink(archivePath).catch(() => {});
  }
}

export const submitFeedbackHandler = wrapIpcHandler(
  "submitFeedback",
  (_event: IpcMainInvokeEvent, payload: Payload) => submitFeedback(payload),
);
