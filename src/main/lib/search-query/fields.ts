import type { FieldId, FieldKind } from "./types.js";

export interface FlagDef {
  id: string;
  en: string;
  ko: string;
  label: string;
}

export interface FieldDef {
  id: FieldId;
  en: string;
  ko: string;
  kind: FieldKind;
  label: string;
  example: string;
  flags?: FlagDef[];
}

const IS_FLAGS: FlagDef[] = [
  { id: "fav", en: "fav", ko: "즐겨찾기", label: "즐겨찾기한 작품" },
  { id: "clear", en: "clear", ko: "클리어", label: "클리어한 작품" },
  { id: "hidden", en: "hidden", ko: "숨김", label: "숨긴 작품" },
  { id: "compressed", en: "compressed", ko: "압축", label: "압축 파일 작품" },
  {
    id: "played",
    en: "played",
    ko: "플레이함",
    label: "플레이한 적 있는 작품",
  },
  {
    id: "translated",
    en: "translated",
    ko: "번역",
    label: "제목이 번역된 작품",
  },
  { id: "game", en: "game", ko: "게임", label: "게임으로 분류된 작품" },
];

const HAS_FLAGS: FlagDef[] = [
  { id: "id", en: "id", ko: "아이디", label: "외부 작품 ID가 있는 작품" },
  { id: "thumb", en: "thumb", ko: "썸네일", label: "썸네일이 있는 작품" },
  { id: "memo", en: "memo", ko: "메모", label: "메모가 있는 작품" },
];

export const FIELD_DEFS: readonly FieldDef[] = [
  {
    id: "tag",
    en: "tag",
    ko: "태그",
    kind: "relation",
    label: "태그",
    example: "tag:RPG",
  },
  {
    id: "circle",
    en: "circle",
    ko: "서클",
    kind: "relation",
    label: "서클",
    example: "circle:Team",
  },
  {
    id: "category",
    en: "category",
    ko: "카테고리",
    kind: "relation",
    label: "카테고리",
    example: "category:RPG",
  },
  {
    id: "provider",
    en: "provider",
    ko: "제공자",
    kind: "provider",
    label: "제공자",
    example: "provider:dlsite",
  },
  {
    id: "id",
    en: "id",
    ko: "아이디",
    kind: "externalId",
    label: "외부 작품 ID",
    example: "id:RJ123456",
  },
  {
    id: "memo",
    en: "memo",
    ko: "메모",
    kind: "memo",
    label: "메모 내용",
    example: "memo:후속작",
  },
  {
    id: "download",
    en: "download",
    ko: "다운로드",
    kind: "count",
    label: "다운로드 수",
    example: "download>10k",
  },
  {
    id: "rating",
    en: "rating",
    ko: "별점",
    kind: "rating",
    label: "평균 별점",
    example: "rating>=4",
  },
  {
    id: "review",
    en: "review",
    ko: "리뷰",
    kind: "count",
    label: "리뷰 수",
    example: "review>100",
  },
  {
    id: "myrating",
    en: "myrating",
    ko: "내별점",
    kind: "rating",
    label: "내 별점",
    example: "myrating>=4",
  },
  {
    id: "playtime",
    en: "playtime",
    ko: "플레이시간",
    kind: "duration",
    label: "플레이 시간",
    example: "playtime>10h",
  },
  {
    id: "size",
    en: "size",
    ko: "용량",
    kind: "size",
    label: "용량",
    example: "size>1gb",
  },
  {
    id: "release",
    en: "release",
    ko: "발매일",
    kind: "date",
    label: "발매일",
    example: "release>2023-06",
  },
  {
    id: "added",
    en: "added",
    ko: "추가일",
    kind: "date",
    label: "라이브러리에 추가한 날",
    example: "added>2024",
  },
  {
    id: "lastplayed",
    en: "lastplayed",
    ko: "최근플레이",
    kind: "date",
    label: "마지막으로 플레이한 날",
    example: "lastplayed<2024-01",
  },
  {
    id: "is",
    en: "is",
    ko: "상태",
    kind: "flag",
    label: "작품 상태",
    example: "is:fav",
    flags: IS_FLAGS,
  },
  {
    id: "has",
    en: "has",
    ko: "있음",
    kind: "flag",
    label: "가지고 있는 정보",
    example: "has:thumb",
    flags: HAS_FLAGS,
  },
];

export function resolveField(name: string): FieldDef | undefined {
  const lower = name.toLowerCase();
  return FIELD_DEFS.find((def) => def.en === lower || def.ko === name);
}

export function resolveFlag(def: FieldDef, name: string): FlagDef | undefined {
  const lower = name.toLowerCase();
  return def.flags?.find((flag) => flag.en === lower || flag.ko === name);
}
