import { Page } from "puppeteer-core";
import { db } from "../db/db-manager.js";
import { extractExternalIdFromPath } from "../lib/external-id.js";
import { createLogger } from "../utils/logger.js";
import { getEnableGoogleCollector } from "../store.js";
import type { TranslationResult } from "../services/translator.js";
import { updateUserGameDataExternalKey } from "../services/user-game-data.js";
import { deleteImage, downloadImage } from "../utils/downloader.js";
import { toAbsolutePath } from "../utils/image-path.js";
import { CienCollector } from "./cien-collector.js";
import { DLSiteCollector } from "./dlsite-collector.js";
import { GetchuCollector } from "./getchu-collector.js";
import { FanzaCollector } from "./fanza-collector.js";
import { GoogleCollector } from "./google-collector.js";
import { ItchCollector } from "./itch-collector.js";
import { SteamCollector } from "./steam-collector.js";
import { VndbCollector } from "./vndb-collector.js";

const log = createLogger("Registry");

/** 자동 번역기가 남기는 translationSource 값 */
const AUTO_TRANSLATION_SOURCE: TranslationResult["source"] = "google";

/**
 * 컬렉터가 수집한 정보의 결과 타입
 * DB 스키마에 맞춰 관계 테이블을 위한 배열 형태로 정의
 */
export interface CollectorResult {
  /** 썸네일 URL */
  thumbnailUrl: string | null;
  /** 추가 이미지 URL들 (DLSite 샘플 이미지 등) */
  images: string[];
  /** 게임 제목 (games.title) */
  title: string | null;
  /** 발매일 (games.publishDate) */
  publishDate: Date | null;
  /** 사이트 외부 평균 평점 (0-5, games.externalRating). 없으면 null */
  rating: number | null;
  /** 사이트 외부 리뷰 수 (games.externalReviewCount). 없으면 null */
  reviewCount: number | null;
  /** 사이트 다운로드/판매 수 (games.downloadCount). 제공하지 않으면 null */
  downloadCount: number | null;
  /** 제작사 목록 (makers 테이블 → gameMakers) */
  makers: string[];
  /** 카테고리 목록 (categories 테이블 → gameCategories) */
  categories: string[];
  /** 태그 목록 (tags 테이블 → gameTags) */
  tags: string[];
  /** 외부 ID (games.externalId) */
  externalId: string | null;
  /** 제공자 (games.provider) */
  provider: string | null;
}

export interface Collector {
  name: string;
  getId: (path: string) => Promise<string | undefined>;
  fetchInfo: ({
    path,
    id,
    page,
  }: {
    path: string;
    id: string;
    page?: Page;
  }) => Promise<CollectorResult | undefined>;
  /** 외부 사이트 URL 생성 */
  getUrl?: (id: string) => string;
}

// Fallback 컬렉터: 다른 컬렉터가 정보를 찾지 못했을 때만 사용
export const fallbackCollector: Collector = GoogleCollector;

/**
 * 게임 경로에 맞는 컬렉터를 찾습니다.
 * 1단계: 경로의 외부 ID로 컬렉터 결정 (우선순위·탐색 범위는 extractExternalIdFromPath)
 * 2단계: 못 찾으면 GoogleCollector 실행
 */
export async function findCollector(path: string) {
  // 1단계: 게임 폴더부터 상위로 올라가며 외부 ID 탐색
  const match = extractExternalIdFromPath(path);
  if (match) {
    const collector = PROVIDER_COLLECTORS[match.provider];
    log.debug(`컬렉터 매칭: ${collector.name} (id: ${match.id}) — ${path}`);
    return { collector, id: match.id };
  }

  // 2단계: 일반 컬렉터가 모두 실패하면 GoogleCollector 실행
  // 단, 설정에서 비활성화된 경우 실행하지 않음
  if (!(await getEnableGoogleCollector())) {
    log.debug(`컬렉터 매칭 실패, Google 폴백은 비활성화됨 — ${path}`);
    return undefined;
  }

  const fallbackId = await fallbackCollector.getId(path);
  if (fallbackId) {
    log.debug(`Google 폴백으로 매칭 (id: ${fallbackId}) — ${path}`);
    return {
      collector: fallbackCollector,
      id: fallbackId,
    } as { collector: Collector; id: string };
  }

  log.warn(`매칭되는 컬렉터 없음: ${path}`);
  return undefined;
}

/**
 * 컬렉터 결과를 DB에 저장
 * 관계 테이블(game_makers, game_categories, game_tags)에 올바르게 저장
 */
export async function saveInfo(path: string, info: CollectorResult) {
  const {
    title,
    publishDate,
    rating,
    reviewCount,
    downloadCount,
    makers,
    categories,
    tags,
    externalId,
    provider,
    thumbnailUrl,
    images,
  } = info;

  const existingGame = await db("games")
    .where({ path })
    .select("thumbnail", "title", "translationSource")
    .first();
  // 자동 번역은 옛 제목(폴더명 등)의 번역이라 비워서 다시 번역되게 한다. 수동 번역은 둔다
  const clearAutoTranslation =
    !!title &&
    !!existingGame &&
    title !== existingGame.title &&
    existingGame.translationSource === AUTO_TRANSLATION_SOURCE;
  const existingImagePaths: string[] = (
    await db("gameImages").where({ game_path: path }).select("path")
  ).map((image: { path: string }) => image.path);

  // 판매 페이지가 내려가 빈 결과가 와도 기존 이미지를 잃지 않도록,
  // 새로 받은 뒤에 교체하고 옛 파일은 커밋 후 지운다
  let thumbnailPath: string | null = null;
  if (thumbnailUrl) {
    try {
      thumbnailPath = await downloadImage(thumbnailUrl, path, 0);
    } catch (error) {
      log.warn(
        `썸네일 다운로드 실패, 기존 썸네일 유지: ${thumbnailUrl}`,
        error,
      );
    }
  }

  // 썸네일 실패 시에도 0번 파일(기존 썸네일)을 덮어쓰지 않도록 1번부터 저장
  const extraPaths: string[] = [];
  for (const image of images) {
    if (thumbnailUrl && image === thumbnailUrl) {
      continue;
    }
    try {
      extraPaths.push(await downloadImage(image, path, extraPaths.length + 1));
    } catch (error) {
      log.warn(`이미지 다운로드 실패, 스킵: ${image}`, error);
    }
  }

  const oldThumbnail: string | null = existingGame?.thumbnail ?? null;
  const replaceImages = thumbnailPath !== null || extraPaths.length > 0;
  // 썸네일만 실패했다면 기존 썸네일을 캐러셀 맨 앞에 남긴다
  const leadImage =
    thumbnailPath ??
    (oldThumbnail && existingImagePaths.includes(oldThumbnail)
      ? oldThumbnail
      : null);
  const newImagePaths = [
    ...new Set([...(leadImage ? [leadImage] : []), ...extraPaths]),
  ];

  // 트랜잭션으로 DB 저장
  const tx = await db.transaction();
  try {
    // games 테이블 업데이트 (썸네일 경로 포함)
    await tx("games")
      .update({
        title: title ?? undefined,
        publishDate: publishDate ?? undefined,
        externalRating: rating ?? undefined,
        externalReviewCount: reviewCount ?? undefined,
        downloadCount: downloadCount ?? undefined,
        externalId: externalId ?? undefined,
        provider: provider ?? undefined,
        thumbnail: thumbnailPath ?? undefined,
        isLoadedInfo: true,
        ...(clearAutoTranslation && {
          translatedTitle: null,
          translationSource: null,
          translatedAt: null,
        }),
      })
      .where({ path });

    // 2. makers 저장 (upsert)
    if (makers.length > 0) {
      // 기존 관계 삭제
      await tx("gameMakers").delete().where({ gamePath: path });

      for (const makerName of makers) {
        const [maker] = await tx("makers")
          .insert({ name: makerName, createdAt: db.fn.now() })
          .onConflict("name")
          .merge()
          .returning("id");
        await tx("gameMakers")
          .insert({ gamePath: path, makerId: maker.id })
          .onConflict()
          .ignore();
      }
    }

    // 3. categories 저장 (upsert)
    if (categories.length > 0) {
      // 기존 관계 삭제
      await tx("gameCategories").delete().where({ gamePath: path });

      for (const categoryName of categories) {
        const [category] = await tx("categories")
          .insert({ name: categoryName, sortOrder: 0, createdAt: db.fn.now() })
          .onConflict("name")
          .merge()
          .returning("id");
        await tx("gameCategories")
          .insert({ gamePath: path, categoryId: category.id })
          .onConflict()
          .ignore();
      }
    }

    // 4. tags 저장 (upsert)
    if (tags.length > 0) {
      // 기존 관계 삭제
      await tx("gameTags").delete().where({ gamePath: path });

      for (const tagName of tags) {
        const [tag] = await tx("tags")
          .insert({ name: tagName, createdAt: db.fn.now() })
          .onConflict("name")
          .merge()
          .returning("id");
        await tx("gameTags")
          .insert({ gamePath: path, tagId: tag.id })
          .onConflict()
          .ignore();
      }
    }

    if (replaceImages) {
      await tx("gameImages").delete().where({ game_path: path });
      for (let i = 0; i < newImagePaths.length; i++) {
        await tx("gameImages").insert({
          game_path: path,
          path: newImagePaths[i],
          sort_order: i,
        });
      }
    }

    await tx.commit();

    // user_game_data에 external_key 연결
    if (provider && externalId) {
      await updateUserGameDataExternalKey(path, provider, externalId);
    }
  } catch (error) {
    log.error(`수집 정보 저장 실패: ${path}`, error);
    await tx.rollback();
    throw error;
  }

  if (!replaceImages) return;
  // 새 파일이 같은 이름으로 덮어쓴 옛 파일은 지우면 안 된다
  const absolute = (p: string) => toAbsolutePath(p) ?? p;
  const keep = new Set(newImagePaths.map(absolute));
  for (const oldPath of existingImagePaths) {
    if (keep.has(absolute(oldPath))) continue;
    try {
      await deleteImage(absolute(oldPath));
    } catch (error) {
      log.warn("기존 이미지 파일 삭제 실패, 계속 진행:", error);
    }
  }
}

/**
 * DB provider 값 → 컬렉터 매핑 (순서 = EXTERNAL_ID_EXTRACTORS 우선순위)
 */
export const PROVIDER_COLLECTORS: Record<string, Collector> = {
  dlsite: DLSiteCollector,
  steam: SteamCollector,
  getchu: GetchuCollector,
  fanza: FanzaCollector,
  itch: ItchCollector,
  cien: CienCollector,
  vndb: VndbCollector,
};

/**
 * 제공자와 외부 ID로 원본 사이트 URL 생성
 */
export function getCollectorUrl(
  provider: string | null,
  externalId: string | null,
): string | null {
  if (!provider || !externalId) return null;

  const collector = PROVIDER_COLLECTORS[provider.toLowerCase()];
  return collector?.getUrl?.(externalId) ?? null;
}
