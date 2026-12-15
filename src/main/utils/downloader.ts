import { createHash, randomBytes } from "crypto";
import { app } from "electron";
import {
  access,
  constants,
  mkdir,
  readFile,
  unlink,
  writeFile,
} from "fs/promises";
import type { IncomingMessage } from "http";
import * as http from "http";
import * as https from "https";
import { join } from "path";
import sharp from "sharp";
import { validateUrl } from "./validator.js";
import { toRelativePath } from "./image-path.js";

export { toRelativePath } from "./image-path.js";

/**
 * 썸네일 저장 디렉토리 경로
 */
export function getThumbnailDir(): string {
  return join(app.getPath("userData"), "thumbnails");
}

/**
 * 이미지 인덱스
 * - 숫자: 수집기가 쓰는 순번 (0 = 썸네일, 1+ = 추가 이미지)
 * - "unique": 사용자가 직접 넣은 이미지. 순번 파일을 덮어쓰지 않도록 고유 이름 사용
 */
export type ImageIndex = number | "unique";

/**
 * 썸네일 파일명 생성 (게임 경로 기반 해시)
 */
export function generateThumbnailFilename(
  gamePath: string,
  index: ImageIndex = 0,
): string {
  const hash = createHash("md5").update(gamePath).digest("hex");
  if (index === "unique") {
    const id = `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
    return `${hash}_u${id}.jpg`;
  }
  // 인덱스가 0이면 (썸네일) 접미사 없음, 1 이상이면 _1, _2 ... 추가
  const suffix = index === 0 ? "" : `_${index}`;
  return `${hash}${suffix}.jpg`;
}

/**
 * 이미지 최적화 설정
 */
const IMAGE_CONFIG = {
  maxWidth: 1280,
  quality: 80,
} as const;

/**
 * 이미지 최적화 (리사이징 + WebP 변환)
 * @param buffer 원본 이미지 버퍼
 * @returns 최적화된 WebP 버퍼
 */
export async function optimizeImage(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .resize(IMAGE_CONFIG.maxWidth, undefined, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: IMAGE_CONFIG.quality })
    .toBuffer();
}

/**
 * URL에서 이미지 다운로드 후 WebP로 변환
 * @param url 이미지 URL
 * @param gamePath 게임 경로
 * @param index 이미지 인덱스 (0 = 썸네일, 1+ = 추가 이미지, "unique" = 사용자 추가)
 */
export async function downloadImage(
  url: string,
  gamePath: string,
  index: ImageIndex = 0,
): Promise<string> {
  const thumbnailDir = getThumbnailDir();
  await mkdir(thumbnailDir, { recursive: true });

  // WebP 확장자로 저장
  const filename = generateThumbnailFilename(gamePath, index);
  const webpFilename = filename.replace(/\.[^.]+$/, ".webp");
  const filePath = join(thumbnailDir, webpFilename);

  // base64 data URL 처리
  if (url.startsWith("data:")) {
    const matches = url.match(/^data:image\/(\w+);base64,(.+)$/);
    if (!matches) {
      throw new Error("잘못된 data URL 형식");
    }
    const buffer = Buffer.from(matches[2], "base64");
    const optimized = await optimizeImage(buffer);
    await writeFile(filePath, optimized);
    return toRelativePath(filePath) ?? filePath;
  }

  const buffer = await fetchImageBuffer(url);
  const optimized = await optimizeImage(buffer);
  await writeFile(filePath, optimized);
  return toRelativePath(filePath) ?? filePath;
}

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * URL에서 이미지 원본 바이트를 받아온다 (저장하지 않음)
 * @param url 이미지 URL (http/https)
 */
export function fetchImageBuffer(url: string): Promise<Buffer> {
  return getImageBuffer(url, MAX_REDIRECTS);
}

function getImageBuffer(url: string, redirectsLeft: number): Promise<Buffer> {
  // URL 검증 (리다이렉트 대상도 다시 검증된다)
  validateUrl(url);

  return new Promise((resolve, reject) => {
    const client = url.startsWith("https") ? https : http;

    // URL에서 origin 추출하여 Referer 헤더로 설정 (Getchu 등 hotlinking 방지 사이트 대응)
    const urlObj = new URL(url);
    const referer = `${urlObj.protocol}//${urlObj.host}/`;

    const request = client.get(
      url,
      { headers: { Referer: referer } },
      (response: IncomingMessage) => {
        const status = response.statusCode ?? 0;
        if (status !== 200) {
          // 본문을 비워야 소켓이 타임아웃까지 남지 않는다
          response.resume();
          const location = response.headers.location;
          if (REDIRECT_STATUSES.has(status) && location) {
            if (redirectsLeft <= 0) {
              reject(new Error("다운로드 실패: 리다이렉트가 너무 많습니다"));
              return;
            }
            getImageBuffer(new URL(location, url).href, redirectsLeft - 1).then(
              resolve,
              reject,
            );
            return;
          }
          reject(new Error(`다운로드 실패: ${response.statusCode}`));
          return;
        }

        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
      },
    );

    request.on("error", reject);
    request.setTimeout(10000, () => {
      request.destroy();
      reject(new Error("다운로드 타임아웃"));
    });
  });
}

/**
 * 미리보기용 이미지 data URL 생성 (작게 줄인 WebP, 디스크에 저장하지 않음)
 */
export async function toPreviewDataUrl(buffer: Buffer): Promise<string> {
  const webp = await sharp(buffer)
    .resize(480, undefined, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
  return `data:image/webp;base64,${webp.toString("base64")}`;
}

/**
 * 이미지 파일 삭제
 */
export async function deleteImage(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch {
    // 파일이 없으면 무시
  }
}

/**
 * 썸네일 파일 삭제 (이미지 삭제와 동일)
 */
export async function deleteThumbnail(filePath: string): Promise<void> {
  return deleteImage(filePath);
}

/**
 * 파일 복사 후 WebP로 변환
 * @param sourcePath 원본 파일 경로
 * @param gamePath 게임 경로 (파일명 생성용)
 * @param index 이미지 인덱스 (0 = 썸네일, 1+ = 추가 이미지, "unique" = 사용자 추가)
 */
export async function copyImage(
  sourcePath: string,
  gamePath: string,
  index: ImageIndex = 0,
): Promise<string> {
  const thumbnailDir = getThumbnailDir();
  await mkdir(thumbnailDir, { recursive: true });

  // 원본 파일 존재 확인
  try {
    await access(sourcePath, constants.R_OK);
  } catch {
    throw new Error(`원본 파일을 읽을 수 없습니다: ${sourcePath}`);
  }

  // WebP 확장자로 저장
  const filename = generateThumbnailFilename(gamePath, index).replace(
    /\.[^.]+$/,
    ".webp",
  );
  const destPath = join(thumbnailDir, filename);

  // 파일 읽기 → 최적화 → 저장
  const buffer = await readFile(sourcePath);
  const optimized = await optimizeImage(buffer);
  await writeFile(destPath, optimized);

  return toRelativePath(destPath) ?? destPath;
}
