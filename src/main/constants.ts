/**
 * 버그 제보·건의 Worker 주소 (app-feedback 저장소). 개발 중에는 환경 변수로 로컬 Worker를 가리킬 수 있다
 */
export const FEEDBACK_ENDPOINT =
  process.env.FEEDBACK_ENDPOINT ?? "https://feedback.hopoduck.com/v1/feedback";

/**
 * 압축 파일 확장자
 *
 * 전부 소문자로 검사 필요
 */
export const COMPRESS_FILE_TYPE = [
  ".zip",
  ".rar",
  ".7z",
  ".tar",
  ".gz",
  ".tgz",
  ".bz2",
  ".alz",
  ".egg",
] as const;
