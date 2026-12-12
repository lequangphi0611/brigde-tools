import type { DraftRuleSet } from "../domain/worklog-draft.ts";

/**
 * Bộ rule đang dùng của người dùng nhìn từ Worklog (095 D-7): bản chụp phiên bản hiện hành, hoặc `null` khi chưa có. Composition root cài
 * bằng adapter bọc `ReadRuleSetSnapshot.current` của Logging Rules (ADR-0045); Worklog không import Logging Rules. Đồng bộ, không cache.
 */
export interface ActiveRuleSetReader {
  current(userId: number): DraftRuleSet | null;
}
