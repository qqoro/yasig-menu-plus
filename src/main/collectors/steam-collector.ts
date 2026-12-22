import SteamUser from "steam-user";
import { extractSteamId } from "../lib/external-id.js";
import { createLogger } from "../utils/logger.js";
import { getSteamTagMap } from "./steam-tag-map.js";
import { Collector, type CollectorResult } from "./registry.js";
import { politeFetch } from "../utils/polite-fetch.js";

const log = createLogger("SteamCollector");

/** appreviews 요약에서 0-5 평점 계산(긍정 비율 × 5, 2자리 반올림). 리뷰 0개면 null */
export function computeSteamRating(
  summary:
    { total_positive?: number; total_reviews?: number } | null | undefined,
): number | null {
  if (!summary) return null;
  const total = Number(summary.total_reviews ?? 0);
  const positive = Number(summary.total_positive ?? 0);
  if (total <= 0) return null;
  return Math.round((positive / total) * 5 * 100) / 100;
}

/** appreviews 요약에서 리뷰 수를 반환. 리뷰가 없거나 값이 없으면 null */
export function parseSteamReviewCount(
  summary: { total_reviews?: number } | null | undefined,
): number | null {
  if (!summary) return null;
  const total = Number(summary.total_reviews ?? 0);
  return total > 0 ? total : null;
}

/** store_tags(ID 객체/배열)를 인기순 유지하며 태그명 배열로 변환 */
export function resolveStoreTags(
  storeTags: Record<string, unknown> | number[] | null | undefined,
  tagMap: Map<number, string>,
  limit = 20,
): string[] {
  if (!storeTags) return [];
  const ids = Array.isArray(storeTags) ? storeTags : Object.values(storeTags);
  const names: string[] = [];
  for (const raw of ids) {
    const id = Number(raw);
    if (!Number.isFinite(id)) continue;
    const name = tagMap.get(id);
    if (name && !names.includes(name)) names.push(name);
    if (names.length >= limit) break;
  }
  return names;
}

/**
 * steam-user는 끊긴 상태의 요청을 조용히 버리고 getProductInfo 기본 타임아웃이 60분이라,
 * 직접 시간 제한을 두지 않으면 수집 작업이 '실행 중'에 묶인다
 */
export const STEAM_TIMEOUT_MS = 30_000;

/**
 * SteamUser 클라이언트 (재사용을 위한 싱글톤)
 */
let steamClient: SteamUser | null = null;
let loginPromise: Promise<SteamUser> | null = null;

/** 클라이언트를 버린다. 다음 호출이 새로 접속한다 */
function discardClient(client: SteamUser): void {
  if (steamClient === client) steamClient = null;
  client.removeAllListeners();
  // 리스너 없는 error 이벤트는 프로세스 예외가 되므로 빈 리스너를 남긴다
  client.on("error", () => {});
  try {
    client.logOff();
  } catch {
    // 이미 끊긴 클라이언트
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  label: string,
  onTimeout: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error(`Steam ${label} 시간 초과 (${STEAM_TIMEOUT_MS}ms)`));
    }, STEAM_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * SteamUser 클라이언트 초기화 (익명 로그인)
 */
function getSteamClient(): Promise<SteamUser> {
  if (steamClient) return Promise.resolve(steamClient);
  if (loginPromise) return loginPromise;

  const client = new SteamUser({
    enablePicsCache: true, // PIC 캐시 활성화
  });

  const login = new Promise<SteamUser>((resolve, reject) => {
    client.on("loggedOn", () => {
      log.info("익명 로그인 성공");
      steamClient = client;
      resolve(client);
    });

    client.on("error", (err) => {
      log.error("Steam 연결 에러:", err);
      discardClient(client);
      reject(err);
    });

    // 자동 재접속 중에도 요청이 버려지므로 캐시에서 빼고 새로 접속하게 한다
    client.on("disconnected", () => {
      log.warn("Steam 연결 끊김, 클라이언트 폐기");
      discardClient(client);
      reject(new Error("Steam 연결 끊김"));
    });

    client.logOn({ anonymous: true });
  });

  loginPromise = withTimeout(login, "로그인", () =>
    discardClient(client),
  ).finally(() => {
    loginPromise = null;
  });
  return loginPromise;
}

/** 시간 제한을 둔 앱 정보 조회. 시간 초과면 클라이언트를 버린다 */
async function getProductInfo(appId: number) {
  const client = await getSteamClient();
  return withTimeout(client.getProductInfo([appId], [], true), "앱 정보", () =>
    discardClient(client),
  );
}

/**
 * Steam API 응답 타입 (기존 방식용)
 */
interface SteamApiResponse {
  [appId: string]: {
    success: boolean;
    data?: {
      name: string;
      release_date: {
        coming_soon: boolean;
        date: string;
      };
      developers: string[];
      genres: {
        id: string;
        description: string;
      }[];
      header_image: string;
      screenshots: {
        id: number;
        path_thumbnail: string;
        path_full: string;
      }[];
    };
  };
}

export const SteamCollector: Collector = {
  name: "Steam",
  getId: async (path: string) => extractSteamId(path),

  fetchInfo: async ({ id }) => {
    // steam-user로 메타데이터 수집
    let title: string | null = null;
    let makers: string[] = [];
    let categories: string[] = [];
    let tags: string[] = [];
    let publishDate: Date | null = null;

    try {
      const appId = Number.parseInt(id);
      const result = await getProductInfo(appId);
      const appInfo = result.apps[appId];

      if (appInfo?.appinfo) {
        // steam-user 타입이 엄격하므로 any로 캐스팅
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const info = appInfo.appinfo as any;

        // 기본 정보
        title = info.common?.name ?? null;

        // 개발사/퍼블리셔
        if (info.extended?.developer) {
          makers.push(info.extended.developer);
        }

        // 발매일
        if (info.common?.steam_release_date) {
          const timestamp = Number.parseInt(
            info.common.steam_release_date as string,
          );
          if (!isNaN(timestamp)) {
            publishDate = new Date(timestamp * 1000);
          }
        }

        // 사용자 인기 태그 (store_tags ID → 이름 변환)
        if (info.common?.store_tags) {
          const tagMap = await getSteamTagMap();
          tags = resolveStoreTags(info.common.store_tags, tagMap);
        }
      }
    } catch (error) {
      log.warn("steam-user 조회 실패, 웹 API로 계속:", error);
    }

    // 이미지와 장르는 기존 Steam API 사용 (국가 차단될 수 있음)
    let thumbnailUrl: string | null = null;
    let images: string[] = [];

    try {
      const res = await politeFetch(
        `https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=korean`,
      );
      const steam = (await res.json()) as SteamApiResponse | null;
      const info = steam?.[id]?.data;

      if (info) {
        thumbnailUrl = info.header_image ?? null;
        const screenshots = info.screenshots ?? [];
        images = screenshots.map((s) => s.path_full);

        // 장르 (description에서 가져옴)
        if (info.genres) {
          categories = info.genres.map((g) => g.description);
        }
      }
    } catch (error) {
      log.warn("Steam 이미지 API 실패, 썸네일 없이 계속:", error);
    }

    // 평점·리뷰 수: appreviews API의 긍정 비율을 0-5로 환산
    let rating: number | null = null;
    let reviewCount: number | null = null;
    try {
      const reviewRes = await politeFetch(
        `https://store.steampowered.com/ajaxappreviews/${id}?json=1&language=all&purchase_type=all&num_per_page=0`,
      );
      const reviewJson = (await reviewRes.json()) as {
        query_summary?: { total_positive?: number; total_reviews?: number };
      } | null;
      const summary = reviewJson?.query_summary;
      rating = computeSteamRating(summary);
      reviewCount = parseSteamReviewCount(summary);
    } catch (error) {
      log.warn("Steam appreviews 실패, 평점 없이 계속:", error);
    }

    // 데이터가 하나도 없으면 undefined 반환
    if (!title && makers.length === 0 && categories.length === 0) {
      return undefined;
    }

    return {
      title,
      thumbnailUrl,
      images,
      publishDate,
      rating,
      reviewCount,
      downloadCount: null,
      makers,
      categories,
      tags,
      externalId: id,
      provider: "steam",
    } satisfies CollectorResult;
  },
  getUrl: (id) => `https://store.steampowered.com/app/${id}/`,
};
