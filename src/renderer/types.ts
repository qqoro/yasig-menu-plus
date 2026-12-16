/**
 * 렌더러 공용 타입 정의
 */

// Main 프로세스의 타입 재내보내기
export type {
  HiddenTagSettings,
  StoreSchema,
  TitleDisplayMode,
  AutoUpdateSettings,
} from "../main/store.js";
export type { LibraryScanInfo } from "../main/services/library-paths.js";
// IPC로 주고받는 모양이라 main과 같은 정의를 쓴다 (사본은 필드가 어긋났었다)
export type {
  DuplicateGroup,
  DuplicateSearchOptions,
  GameDetailItem,
  GameImageItem,
  GameItem,
  PlaySession,
  SearchQuery,
} from "../main/events.js";
