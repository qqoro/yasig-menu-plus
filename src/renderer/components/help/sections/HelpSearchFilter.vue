<script setup lang="ts">
import { Search, Filter, Ban } from "lucide-vue-next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsNewCard } from "@/composables/useHelpRedDot";
import { FIELD_DEFS } from "@main/lib/search-query";

const isNewCard = useIsNewCard();

const TEXT_KINDS = ["relation", "provider", "externalId", "memo"];
const RANGE_KINDS = ["count", "rating", "duration", "size", "date"];

const specialQueries = FIELD_DEFS.filter((def) =>
  TEXT_KINDS.includes(def.kind),
).map((def) => ({
  prefix: `${def.en}:`,
  description: `${def.label} 검색`,
  example: def.example,
}));

const rangeFields = FIELD_DEFS.filter((def) => RANGE_KINDS.includes(def.kind));
const flagFields = FIELD_DEFS.filter((def) => def.kind === "flag");
const operators = [">", ">=", "<", "<=", ":"];
</script>

<template>
  <div class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold">검색과 필터링</h2>
    <p class="text-muted-foreground text-sm">
      다양한 검색 방법과 필터로 게임을 빠르게 찾을 수 있습니다.
    </p>

    <!-- 기본 검색 -->
    <Card id="search-filter--basic-search" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Search :size="16" />
          기본 검색
          <span
            v-if="isNewCard('search-filter--basic-search')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul class="text-muted-foreground flex flex-col gap-1.5 text-sm">
          <li>
            검색창에 텍스트를 입력하면 게임 제목, 번역 제목, 원본명에서
            검색합니다.
          </li>
          <li>
            <kbd
              class="bg-muted text-muted-foreground inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
              >Ctrl+F</kbd
            >
            단축키로 검색창에 포커스를 맞출 수 있습니다.
          </li>
        </ul>
      </CardContent>
    </Card>

    <!-- 특별 검색어 -->
    <Card id="search-filter--special-query" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Search :size="16" />
          특별 검색어
          <span
            v-if="isNewCard('search-filter--special-query')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p class="text-muted-foreground mb-3 text-sm">
          접두어를 사용해 특정 필드로 검색할 수 있습니다. 일반 검색어와 조합도
          가능합니다.
        </p>
        <div class="flex flex-col gap-2.5">
          <div
            v-for="query in specialQueries"
            :key="query.prefix"
            class="flex items-center justify-between"
          >
            <div class="flex flex-col">
              <span class="text-sm">{{ query.description }}</span>
              <span class="text-muted-foreground text-xs"
                >예: {{ query.example }}</span
              >
            </div>
            <kbd
              class="bg-muted text-muted-foreground inline-flex min-w-16 items-center justify-center rounded border px-2 py-0.5 text-xs font-medium"
            >
              {{ query.prefix }}
            </kbd>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 고급 검색 조건 -->
    <Card id="search-filter--advanced-query" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Search :size="16" />
          고급 검색 조건
          <span
            v-if="isNewCard('search-filter--advanced-query')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <p class="text-muted-foreground text-sm">
          숫자와 날짜는 비교 연산자로 범위를 지정할 수 있습니다. 필드 이름은
          영문과 한글 모두 사용할 수 있고, 여러 조건은 띄어쓰기로 이어 쓰면 모두
          만족하는 게임만 찾습니다.
        </p>

        <div class="flex flex-col gap-2.5">
          <div
            v-for="field in rangeFields"
            :key="field.id"
            class="flex items-center justify-between gap-4"
          >
            <div class="flex flex-col">
              <span class="text-sm">{{ field.label }}</span>
              <span class="text-muted-foreground text-xs"
                >예: {{ field.example }}</span
              >
            </div>
            <kbd
              class="bg-muted text-muted-foreground inline-flex items-center justify-center rounded border px-2 py-0.5 text-xs font-medium"
            >
              {{ field.en }} / {{ field.ko }}
            </kbd>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <strong class="text-sm">상태 값 (is: / has:)</strong>
          <div
            v-for="field in flagFields"
            :key="field.id"
            class="flex flex-col gap-1"
          >
            <span class="text-muted-foreground text-xs">
              {{ field.en }}: / {{ field.ko }}: — {{ field.label }}
            </span>
            <ul class="text-muted-foreground flex flex-col gap-0.5 text-sm">
              <li v-for="flag in field.flags" :key="flag.id">
                <kbd
                  class="bg-muted text-muted-foreground inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
                  >{{ field.en }}:{{ flag.en }}</kbd
                >
                {{ flag.ko }} · {{ flag.label }}
              </li>
            </ul>
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <strong class="text-sm">연산자</strong>
          <div class="flex flex-wrap gap-1.5">
            <kbd
              v-for="op in operators"
              :key="op"
              class="bg-muted text-muted-foreground inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
              >{{ op }}</kbd
            >
          </div>
          <p class="text-muted-foreground text-sm">
            <code>&gt;</code> 초과, <code>&gt;=</code> 이상,
            <code>&lt;</code> 미만, <code>&lt;=</code> 이하입니다. 단위는
            <code>10k</code>, <code>1gb</code>, <code>10h</code>처럼 붙여 쓸 수
            있습니다.
          </p>
          <p class="text-muted-foreground text-sm">
            <code>:</code>(또는 <code>=</code>)는 입력한 자릿수만큼의 구간에
            맞는 값을 찾습니다. 예를 들어 <code>rating:4.5</code>는 4.5 이상 4.6
            미만, <code>added:2024</code>는 2024년에 추가한 작품입니다.
          </p>
          <p class="text-muted-foreground text-sm">
            날짜는 <code>2023</code>, <code>2023-06</code>,
            <code>2023-06-15</code>처럼 씁니다. 날짜에 <code>&gt;</code>를 쓰면
            그 기간이 끝난 뒤를 찾으므로 <code>release&gt;2023</code>은
            2024년부터입니다.
          </p>
          <p class="text-muted-foreground text-sm">
            단위를 생략하면 플레이 시간은 시간, 용량은 MB로 봅니다.
          </p>
        </div>

        <div class="flex flex-col gap-1.5">
          <strong class="text-sm">따옴표</strong>
          <p class="text-muted-foreground text-sm">
            값에 띄어쓰기가 있으면 따옴표로 감쌉니다. 예:
            <code>circle:"Team ABC"</code>
          </p>
        </div>
      </CardContent>
    </Card>

    <!-- 자동완성 -->
    <Card id="search-filter--autocomplete" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Search :size="16" />
          자동완성
          <span
            v-if="isNewCard('search-filter--autocomplete')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul class="text-muted-foreground flex flex-col gap-1.5 text-sm">
          <li>
            <kbd
              class="bg-muted text-muted-foreground inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
              >Ctrl+Space</kbd
            >
            자동완성 목록을 표시합니다.
          </li>
          <li>
            <kbd
              class="bg-muted text-muted-foreground inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
              >Tab</kbd
            >
            다음 항목으로 이동합니다.
          </li>
          <li>
            <kbd
              class="bg-muted text-muted-foreground inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
              >Enter</kbd
            >
            선택된 항목을 검색어에 반영합니다.
          </li>
        </ul>
      </CardContent>
    </Card>

    <!-- 제외 검색 -->
    <Card id="search-filter--exclude-search" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Ban :size="16" />
          제외 검색
          <span
            v-if="isNewCard('search-filter--exclude-search')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p class="text-muted-foreground text-sm">
          태그, 서클명, 카테고리를 우클릭하면 해당 항목이 포함된 게임을 검색
          결과에서 제외할 수 있습니다. 다시 우클릭하면 제외가 해제됩니다.
        </p>
      </CardContent>
    </Card>

    <!-- 필터 패널 -->
    <Card id="search-filter--filter-panel" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Filter :size="16" />
          필터 패널
          <span
            v-if="isNewCard('search-filter--filter-panel')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p class="text-muted-foreground mb-2 text-sm">
          화면 좌측 필터 패널에서 상태별 필터를 적용할 수 있습니다. 각 버튼을
          반복 클릭하면 필터가 순환합니다:
        </p>
        <ul class="text-muted-foreground flex flex-col gap-1 text-sm">
          <li>
            <strong class="text-foreground">즐겨찾기</strong> → 즐겨찾기만 →
            비즐겨찾기만 → 전체
          </li>
          <li>
            <strong class="text-foreground">클리어</strong> → 클리어만 →
            미클리어만 → 전체
          </li>
          <li>
            <strong class="text-foreground">압축</strong> → 압축만 → 일반만 →
            전체
          </li>
          <li>
            <strong class="text-foreground">외부 ID</strong> → ID 있음 → ID 없음
            → 전체
          </li>
          <li>
            <strong class="text-foreground">숨김</strong>: 숨김 처리된 게임 표시
            토글
          </li>
          <li>
            <strong class="text-foreground">제공자</strong> → DLSite → Steam →
            Getchu → FANZA → itch.io → Ci-en → VNDB → 전체
          </li>
        </ul>
        <p class="text-muted-foreground mt-2 text-sm">
          제공자는 정보를 수집해 온 사이트를 뜻하며, 전체 상태에서는 정보를
          수집하지 않은 게임까지 모두 표시됩니다.
        </p>
        <p class="text-muted-foreground mt-2 text-sm">
          라이브러리 경로가 2개 이상일 경우, 경로별 활성화/비활성화도
          가능합니다.
        </p>
      </CardContent>
    </Card>
  </div>
</template>
