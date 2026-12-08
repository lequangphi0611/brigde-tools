import type { TranslationReady } from "../../../tools/translator/shared/events/translation-events.ts";
import { onTranslationReady } from "../domain/read-state.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Handler của `TranslationReady` (006b, ADR-0011): bản dịch mới làm issue chưa đọc. Đồng bộ, chạy trong
 * transaction của worker dịch; chỉ ghi DB. Issue không có trong bảng thì bỏ qua (không ném, để không
 * rollback bản dịch).
 */
export class MarkUnreadOnTranslationReady {
  constructor(private readonly repository: TrackingRepository) {}

  handle = (event: TranslationReady): void => {
    const state = this.repository.getReadState(event.issueId);
    if (!state) return;
    const next = onTranslationReady(state, event);
    if (next !== state) this.repository.updateReadState(event.issueId, next);
  };
}
