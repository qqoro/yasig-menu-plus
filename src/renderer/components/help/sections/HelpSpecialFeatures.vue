<script setup lang="ts">
import {
  Shuffle,
  WifiOff,
  ZoomIn,
  Clock,
  HardDrive,
  Zap,
  PenLine,
} from "lucide-vue-next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsNewCard } from "@/composables/useHelpRedDot";

const isNewCard = useIsNewCard();

const cheatShortcuts = [
  { key: "C", description: "치트 창 열기·닫기" },
  { key: "Ctrl+K", description: "기능 찾기" },
  { key: "Ctrl+T", description: "텔레포트" },
  { key: "M", description: "미니맵" },
  { key: "W", description: "벽 통과 켜기·끄기" },
  { key: "S", description: "메시지 스킵 (누르고 있기)" },
  { key: "H", description: "대화 기록" },
  { key: "Ctrl+S / Ctrl+Q", description: "빠른 저장 / 불러오기" },
];

const renameVariables = [
  "{externalId}",
  "{title}",
  "{originalTitle}",
  "{translatedTitle}",
  "{maker}",
  "{makers}",
  "{category}",
  "{categories}",
  "{publishDate}",
  "{publishYear}",
  "{tag}",
  "{tags}",
  "{provider}",
];
</script>

<template>
  <div class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold">특별 기능</h2>
    <p class="text-muted-foreground text-sm">
      편리한 부가 기능들을 소개합니다.
    </p>

    <!-- RPG Maker 치트 모드 -->
    <Card id="special-features--rpg-cheat" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Zap :size="16" />
          RPG Maker 치트 모드
          <span
            v-if="isNewCard('special-features--rpg-cheat')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div class="text-muted-foreground flex flex-col gap-2 text-sm">
          <p>
            <strong class="text-foreground">RPG Maker MV/MZ</strong> 엔진으로
            만든 게임에 치트 플러그인을 자동 주입하여 실행합니다.
          </p>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">사용 방법</p>
            <ul class="mt-1 flex flex-col gap-1">
              <li>
                게임 카드의 실행 버튼 옆
                <strong class="text-foreground">▼ 드롭다운</strong> →
                <strong class="text-foreground">치트 모드로 실행</strong> 선택
              </li>
              <li>
                또는 게임 카드
                <strong class="text-foreground">우클릭</strong> →
                <strong class="text-foreground">치트 모드로 실행</strong> 선택
              </li>
              <li>
                게임 실행 후
                <kbd
                  class="bg-muted text-muted-foreground inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
                  >C</kbd
                >
                키로 치트 창 열기 (창이 안 보이면 마우스를 게임 화면 왼쪽 위로
                가져가기)
              </li>
            </ul>
          </div>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">주요 기능</p>
            <ul class="mt-1 flex flex-col gap-1">
              <li>
                <strong class="text-foreground">일반 · 전투</strong>: 벽 통과,
                골드·이동 속도, HP/MP/TP 수정, 전투 즉시 승리
              </li>
              <li>
                <strong class="text-foreground">능력치 · 아이템</strong>: 레벨,
                능력치, 스킬, 아이템·장비 개수 수정과 값 고정
              </li>
              <li>
                <strong class="text-foreground">변수 · 스위치</strong>: 이름으로
                찾아 수정, 스냅샷으로 바뀐 값 비교
              </li>
              <li>
                <strong class="text-foreground">이동</strong>: 텔레포트, 위치
                저장, 미니맵
              </li>
              <li>
                <strong class="text-foreground">게임 속도 · 대화</strong>: x0.1
                ~ x10 속도 조절, 메시지 스킵, 지난 대화 다시 보기
              </li>
              <li>
                <strong class="text-foreground">번역</strong>: 번역기를 연결해
                게임 화면이나 치트 창 번역
              </li>
            </ul>
          </div>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">기본 단축키</p>
            <ul class="mt-1 grid grid-cols-2 gap-1">
              <li
                v-for="shortcut in cheatShortcuts"
                :key="shortcut.key"
                class="flex items-center gap-2"
              >
                <kbd
                  class="bg-muted text-muted-foreground inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
                  >{{ shortcut.key }}</kbd
                >
                {{ shortcut.description }}
              </li>
            </ul>
            <p class="mt-1">키는 치트 창의 단축키 설정에서 바꿀 수 있습니다.</p>
          </div>
          <p>
            치트는 게임을 켤 때 새 버전을 확인해 스스로 업데이트합니다(치트 창의
            설정 → 업데이트에서 끌 수 있음). 치트 모드는 게임 데이터를 변경할 수
            있으니 중요한 세이브 데이터는 백업 후 사용하는 것을 권장합니다.
          </p>
        </div>
      </CardContent>
    </Card>

    <!-- 오프라인 경로 -->
    <Card id="special-features--offline-library" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <WifiOff :size="16" />
          오프라인 라이브러리 경로
          <span
            v-if="isNewCard('special-features--offline-library')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div class="text-muted-foreground flex flex-col gap-2 text-sm">
          <p>
            외장 하드나 네트워크 드라이브 등 항상 연결되어 있지 않은 경로를
            <strong class="text-foreground">오프라인 경로</strong>로 설정할 수
            있습니다.
          </p>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">오프라인 경로의 특징</p>
            <ul class="mt-1 flex flex-col gap-1">
              <li>
                <strong class="text-foreground">자동 스캔에서 제외</strong>: 앱
                시작 시 또는 새로고침 시 스캔하지 않습니다.
              </li>
              <li>
                <strong class="text-foreground">게임 목록에는 유지</strong>:
                이전에 스캔한 게임 정보는 그대로 남습니다.
              </li>
              <li>
                <strong class="text-foreground">연결 시 수동 스캔</strong>: 외장
                드라이브를 연결한 후 개별 경로를 수동으로 스캔할 수 있습니다.
              </li>
            </ul>
          </div>
          <p>
            설정 → 라이브러리 경로에서 각 경로 우측의
            <strong class="text-foreground">오프라인</strong> 토글로 설정합니다.
          </p>
        </div>
      </CardContent>
    </Card>

    <!-- 랜덤 선택 -->
    <Card id="special-features--random-select" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Shuffle :size="16" />
          랜덤 선택
          <span
            v-if="isNewCard('special-features--random-select')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div class="text-muted-foreground flex flex-col gap-2 text-sm">
          <p>
            툴바의
            <strong class="text-foreground">주사위 아이콘</strong>을 클릭하면
            현재 검색/필터 결과에서 무작위로 게임을 하나 선택합니다.
          </p>
          <ul class="flex flex-col gap-1">
            <li>
              특별 검색어(
              <kbd
                class="bg-muted text-muted-foreground inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
                >tag:</kbd
              >,
              <kbd
                class="bg-muted text-muted-foreground inline-flex items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
                >circle:</kbd
              >
              등)와 조합하면 특정 조건에서만 랜덤 선택할 수 있습니다.
            </li>
            <li>선택된 게임이 검색창에 표시됩니다.</li>
          </ul>
        </div>
      </CardContent>
    </Card>

    <!-- 줌 레벨 -->
    <Card id="special-features--zoom-level" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <ZoomIn :size="16" />
          줌 레벨
          <span
            v-if="isNewCard('special-features--zoom-level')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div class="text-muted-foreground flex flex-col gap-2 text-sm">
          <p>
            <kbd
              class="bg-muted text-muted-foreground inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-medium"
              >Ctrl+마우스 휠</kbd
            >
            로 게임 카드의 크기를 조절할 수 있습니다. 1(최소)~10(최대) 단계로
            확대/축소가 가능합니다.
          </p>
          <p>툴바의 +/- 버튼으로도 줌 레벨을 조절할 수 있습니다.</p>
        </div>
      </CardContent>
    </Card>

    <!-- 플레이 시간 추적 -->
    <Card id="special-features--play-time" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <Clock :size="16" />
          플레이 시간 추적
          <span
            v-if="isNewCard('special-features--play-time')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div class="text-muted-foreground flex flex-col gap-2 text-sm">
          <p>게임을 실행하면 자동으로 플레이 시간이 기록됩니다.</p>
          <ul class="flex flex-col gap-1">
            <li>
              <strong class="text-foreground">상세 정보</strong>: 총 플레이
              시간을 확인할 수 있습니다.
            </li>
            <li>
              <strong class="text-foreground">정렬</strong>: 플레이 시간순으로
              게임을 정렬할 수 있습니다.
            </li>
            <li>
              <strong class="text-foreground">대시보드</strong>: 시간대별,
              요일별 플레이 패턴을 분석할 수 있습니다.
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>

    <!-- 파일명 일괄 변경 -->
    <Card id="special-features--batch-rename" class="gap-2">
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <PenLine :size="16" />
          파일명 일괄 변경
          <span
            v-if="isNewCard('special-features--batch-rename')"
            class="bg-destructive/15 text-destructive rounded px-1 text-[10px] font-semibold"
          >
            NEW
          </span>
          <span
            class="bg-primary/15 text-primary rounded px-1 text-[10px] font-semibold"
          >
            Beta
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div class="text-muted-foreground flex flex-col gap-2 text-sm">
          <p>
            수집된 메타데이터를 활용해 게임 폴더명을 템플릿 기반으로 일괄 변경할
            수 있습니다.
          </p>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">진입 경로</p>
            <p class="mt-1">
              설정 → 라이브러리 →
              <strong class="text-foreground">파일명 관리</strong>
            </p>
          </div>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">사용 방법</p>
            <ul class="mt-1 flex flex-col gap-1">
              <li>
                템플릿 입력창에 원하는 형식을 입력합니다. (예:
                <code
                  class="bg-muted text-muted-foreground rounded px-1 text-xs"
                  >[{externalId}] {title}</code
                >)
              </li>
              <li>
                <strong class="text-foreground">미리보기</strong> 버튼으로 변경
                결과를 확인합니다.
              </li>
              <li>개별 항목의 새 파일명을 직접 수정할 수도 있습니다.</li>
              <li>
                원하는 항목만 선택 후
                <strong class="text-foreground">리네임 실행</strong> 버튼으로
                일괄 변경합니다.
              </li>
            </ul>
          </div>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">사용 가능한 변수</p>
            <div class="mt-1 flex flex-wrap gap-1.5">
              <code
                v-for="v in renameVariables"
                :key="v"
                class="bg-muted text-muted-foreground rounded px-1.5 text-xs"
                >{{ v }}</code
              >
            </div>
          </div>
          <div class="bg-muted/50 rounded-md p-3">
            <p class="font-medium">상태 표시</p>
            <ul class="mt-1 flex flex-col gap-1">
              <li>
                <strong class="text-foreground"
                  ><span class="text-green-500">●</span> 변경 가능</strong
                >: 정상적으로 변경 가능한 항목
              </li>
              <li>
                <strong class="text-foreground"
                  ><span class="text-yellow-500">▲</span> 충돌</strong
                >: 동일 경로에 이미 폴더가 존재함
              </li>
              <li>
                <strong class="text-foreground"
                  ><span class="text-red-500">●</span> 무효</strong
                >: 변경 후 경로가 유효하지 않음
              </li>
              <li>
                <strong class="text-foreground"
                  ><span class="text-muted-foreground">●</span> 변경
                  없음</strong
                >: 현재와 동일한 파일명
              </li>
            </ul>
          </div>
          <p>
            파일명 변경은 복구할 수 없습니다. 소수의 항목으로 먼저 테스트 후
            전체 적용을 권장합니다.
          </p>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
