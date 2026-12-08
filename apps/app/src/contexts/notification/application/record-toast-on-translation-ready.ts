import type { TranslationReady } from "../../../tools/translator/shared/events/translation-events.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import { toastDecision } from "../domain/toast-kind.ts";
import type { ToastRepository } from "./toast-repository.port.ts";

/**
 * Handler của `TranslationReady` (ADR-0011, ADR-0016): ghi nhận "cần báo" (`toast` `pending`), idempotent theo
 * `(issueId, kind)`. Đồng bộ, chạy trong transaction của worker dịch; chỉ ghi DB, không gửi gì. Lỗi ném ra
 * để transaction đó rollback.
 */
export class RecordToastOnTranslationReady {
  constructor(
    private readonly repository: ToastRepository,
    private readonly clock: Clock,
  ) {}

  handle = (event: TranslationReady): void => {
    const kind = toastDecision(event);
    if (kind === null) return;
    this.repository.recordIfAbsent({ projectId: event.projectId, issueId: event.issueId, kind, at: this.clock.now().toISOString() });
  };
}
