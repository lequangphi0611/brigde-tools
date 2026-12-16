import type { TranslationReady } from "../../../shared/events/translation-events.ts";
import { lastTranslatedAtOnReady } from "../domain/read-state.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Handler của `TranslationReady` (006b, ADR-0011): bản dịch mới đặt `Issue.lastTranslatedAt`; chưa đọc với từng người xem được tính
 * lúc đọc (103, ADR-0048), không ghi gì theo người. Đồng bộ, chạy trong transaction của worker dịch; chỉ ghi DB. Issue không có trong
 * bảng thì bỏ qua (không ném, để không rollback bản dịch).
 */
export class MarkUnreadOnTranslationReady {
  constructor(private readonly repository: Pick<TrackingRepository, "getLastTranslatedAt" | "setLastTranslatedAt">) {}

  handle = (event: TranslationReady): void => {
    const current = this.repository.getLastTranslatedAt(event.issueId);
    if (current === undefined) return;
    const next = lastTranslatedAtOnReady(current, event);
    if (next !== current && next !== null) this.repository.setLastTranslatedAt(event.issueId, next);
  };
}
