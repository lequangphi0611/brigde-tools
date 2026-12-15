import type { AccountCreated } from "../../../../../shared/events/identity-events.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Handler của `AccountCreated` (103, ADR-0048): tài khoản mới có mốc đọc = lúc tạo, nên bản dịch trước đó là đã đọc với người đó.
 * Chạy trong transaction của use case tạo tài khoản; chỉ ghi DB. Đã có mốc thì không đổi (idempotent).
 */
export class StartViewerReadState {
  constructor(private readonly repository: Pick<TrackingRepository, "startReadIfAbsent">) {}

  handle = (event: AccountCreated): void => {
    this.repository.startReadIfAbsent(event.viewerId, event.occurredAt);
  };
}
