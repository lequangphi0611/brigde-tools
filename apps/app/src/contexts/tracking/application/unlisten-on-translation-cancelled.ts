import type { IssueTranslationCancelled } from "../../../tools/translator/shared/events/translation-events.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Handler của `IssueTranslationCancelled` (006b, ADR-0011, ADR-0020): issue thôi được theo dõi (`listening = 0`).
 * Đồng bộ, chạy trong transaction của use case huỷ; chỉ ghi DB. Idempotent; issue không tồn tại thì bỏ qua.
 */
export class UnlistenOnTranslationCancelled {
  constructor(private readonly repository: TrackingRepository) {}

  handle = (event: IssueTranslationCancelled): void => {
    this.repository.setListening(event.issueId, false);
  };
}
