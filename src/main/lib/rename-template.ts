/**
 * 파일명 리네임 템플릿 치환 함수
 *
 * 템플릿 문자열의 {variableName} 패턴을 컨텍스트 값으로 치환한다.
 * 배열 필드(makers, categories, tags)는 쉼표+공백으로 결합된다.
 * null 또는 빈 문자열 값은 빈 문자열로 치환된다.
 */

/** 템플릿 치환에 사용할 컨텍스트 */
export interface TemplateContext {
  externalId: string | null;
  title: string;
  originalTitle: string;
  translatedTitle: string | null;
  maker: string | null;
  makers: string[];
  category: string | null;
  categories: string[];
  publishDate: string | null;
  publishYear: string | null;
  tag: string | null;
  tags: string[];
  provider: string | null;
}

/** Windows 파일명으로 사용할 수 없는 문자 */
const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]/g;

/** Windows 예약 장치 이름 (확장자가 붙어도 예약: "NUL.zip") */
const RESERVED_BASENAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

function isReservedName(name: string): boolean {
  return RESERVED_BASENAME.test(name.split(".")[0].trim());
}

/**
 * 파일명으로 사용할 수 없는 부분을 정리한다.
 *
 * - Windows 금지 문자 제거, 공백 정리
 * - 끝의 점·공백 제거: Node는 \\?\ 경로로 이름을 바꿔 그대로 만들어지지만 탐색기에서 열거나 지울 수 없다
 * - 예약 이름(CON, NUL…)은 뒤에 _ 를 붙인다
 */
function sanitizeFilename(name: string): string {
  const sanitized = name
    .replace(INVALID_FILENAME_CHARS, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  return isReservedName(sanitized) ? `${sanitized}_` : sanitized;
}

/**
 * 직접 입력한 파일명의 문제 (없으면 null)
 *
 * 미리보기 화면과 실행 핸들러가 같은 규칙으로 막도록 공유한다.
 */
export function getFilenameProblem(
  name: string,
): { text: string; detail?: string } | null {
  if (!name.trim()) return { text: "이름이 비어 있습니다" };
  const invalidChars = [...new Set(name.match(INVALID_FILENAME_CHARS))];
  if (invalidChars.length > 0) {
    return {
      text: "파일명에 쓸 수 없는 문자가 있습니다",
      detail: `· ${invalidChars.join(" ")}`,
    };
  }
  if (/[. ]$/.test(name)) {
    return { text: "이름이 점이나 공백으로 끝나면 탐색기에서 열 수 없습니다" };
  }
  if (isReservedName(name)) {
    return { text: "Windows에서 쓸 수 없는 예약된 이름입니다" };
  }
  return null;
}

/** 컨텍스트 키와 템플릿 변수명 매핑 */
const TEMPLATE_VARIABLES: {
  key: keyof TemplateContext;
  placeholder: string;
}[] = [
  { key: "externalId", placeholder: "{externalId}" },
  { key: "title", placeholder: "{title}" },
  { key: "originalTitle", placeholder: "{originalTitle}" },
  { key: "translatedTitle", placeholder: "{translatedTitle}" },
  { key: "maker", placeholder: "{maker}" },
  { key: "makers", placeholder: "{makers}" },
  { key: "category", placeholder: "{category}" },
  { key: "categories", placeholder: "{categories}" },
  { key: "publishDate", placeholder: "{publishDate}" },
  { key: "publishYear", placeholder: "{publishYear}" },
  { key: "tag", placeholder: "{tag}" },
  { key: "tags", placeholder: "{tags}" },
  { key: "provider", placeholder: "{provider}" },
];

/**
 * 템플릿 문자열의 변수를 컨텍스트 값으로 치환한다.
 *
 * @param template - "{variableName}" 패턴이 포함된 템플릿 문자열
 * @param context - 치환할 값이 담긴 컨텍스트
 * @returns 치환된 문자열
 */
export function applyTemplate(
  template: string,
  context: TemplateContext,
): string {
  let result = template;

  for (const { key, placeholder } of TEMPLATE_VARIABLES) {
    const value = context[key];

    // null → 빈 문자열, 배열 → 쉼표+공백 결합, 문자열 → 그대로
    let replacement: string;
    if (value === null) {
      replacement = "";
    } else if (Array.isArray(value)) {
      replacement = value.join(", ");
    } else {
      replacement = String(value);
    }

    result = result.replaceAll(placeholder, replacement);
  }

  return sanitizeFilename(result);
}
