import { parsePublishDate } from "./parse-publish-date.js";
import { parse } from "node-html-parser";
import { extractCienId } from "../lib/external-id.js";
import { Collector, type CollectorResult } from "./registry.js";
import { politeFetch } from "../utils/polite-fetch.js";

export const CienCollector: Collector = {
  name: "Ci-en",
  getId: async (path) => extractCienId(path),
  fetchInfo: async ({ id }) => {
    const [creatorId, articleId] = id
      .split("-")
      .map((s) => s.replace(/^0+/, ""));
    const res = await politeFetch(
      `https://ci-en.net/creator/${creatorId}/article/${articleId}`,
    );
    // 오류 페이지를 파싱하면 빈 결과가 '수집 완료'로 저장된다
    if (!res.ok) {
      throw new Error(`Ci-en 응답 오류 ${res.status}: ${id}`);
    }
    const html = await res.text();

    const body = parse(html, {
      blockTextElements: {
        script: false,
        noscript: false,
        style: false,
        pre: false,
      },
    });

    // 게시물 찾기
    const article = body.getElementById(`article-${articleId}`);
    // 연령 확인·삭제된 글 등 게시물이 없는 응답
    if (!article) return undefined;

    // 모든 이미지 수집 (vue-l-image 태그의 src 또는 data-actual 속성)
    const vueImages = article?.querySelectorAll("vue-l-image") ?? [];

    const allImages = Array.from(vueImages)
      .map(
        (img) =>
          img.getAttribute("data-actual") ?? img.getAttribute("src") ?? null,
      )
      .filter((src): src is string => src !== null)
      .map((src) => (src.startsWith("http") ? src : `https:${src}`));

    const thumbnailUrl = allImages.length > 0 ? allImages[0] : null;

    // 제목 수집
    const title = article?.querySelector(".article-title")?.textContent ?? null;

    // 발매일 수집
    const publishDateString =
      article?.parentNode?.parentNode?.querySelector(".e-date")?.innerText;
    const publishDate = parsePublishDate(publishDateString);

    // 제작사 수집
    const makerName =
      article?.parentNode?.parentNode?.querySelector(".e-userName")?.innerText;
    const makers = makerName ? [makerName] : [];

    return {
      title,
      thumbnailUrl,
      images: allImages,
      publishDate,
      rating: null,
      reviewCount: null,
      downloadCount: null,
      makers,
      categories: [],
      tags: [],
      externalId: id,
      provider: "cien",
    } satisfies CollectorResult;
  },
  getUrl: (id) => {
    const [creatorId, articleId] = id.split("-");
    return `https://ci-en.net/creator/${creatorId}/article/${articleId}`;
  },
};
