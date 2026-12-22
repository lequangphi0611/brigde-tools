import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { type WhatsNewReader, type WhatsNewVisibleBatch, unseenBatchesFor, visibleBatchesFor, whatsNewStartDate } from "../domain/visibility.ts";
import type { WhatsNewBatch } from "../domain/whats-new.ts";
import type { AccountCreatedAtReader } from "./account-created-at.port.ts";
import type { WhatsNewSeenRepository } from "./whats-new-seen-repository.port.ts";

/** Phần đọc của `WhatsNewCatalog` mà use case cần: đợt phát hành của lần nạp gần nhất. */
export interface WhatsNewPublishedBatches {
  published(): readonly WhatsNewBatch[];
}

/** Mốc Có gì mới của người đọc; không có tài khoản hoặc `created_at` không đọc được → `null` (không có đợt nào). */
function startDateOf(accounts: AccountCreatedAtReader, userId: number): string | null {
  const createdAt = accounts.createdAtOf(userId);
  return createdAt === null ? null : whatsNewStartDate(createdAt);
}

/**
 * Đợt chưa xem của người đọc (125, D-4; ADR-0059 mục 9): đợt phát hành, không trước mốc, còn mục thấy được, chưa đánh dấu; mục đã lọc,
 * mới nhất trên. Không phụ thuộc giờ hiện tại. Không ghi log, không ghi DB.
 */
export class GetMyUnseenWhatsNew {
  constructor(
    private readonly catalog: WhatsNewPublishedBatches,
    private readonly accounts: AccountCreatedAtReader,
    private readonly seen: WhatsNewSeenRepository,
  ) {}

  execute(reader: WhatsNewReader): WhatsNewVisibleBatch[] {
    const startDate = startDateOf(this.accounts, reader.userId);
    if (startDate === null) return [];
    return unseenBatchesFor(this.catalog.published(), reader, startDate, this.seen.seenBatchIds(reader.userId));
  }
}

/**
 * Đánh dấu đã xem (125, D-6, D-7; ADR-0059 mục 10, 11): chỉ ghi dấu cho id là đợt **đang hiện** với người đọc lúc này (phát hành, không
 * trước mốc, còn mục thấy được; đã đánh dấu rồi vẫn tính). Id khác (không tồn tại, bỏ qua, trước mốc, không còn mục thấy được) bị bỏ
 * qua, không lỗi. Idempotent; ghi trong một `UnitOfWork.run`. Không ghi log, không phát gì.
 */
export class MarkWhatsNewSeen {
  constructor(
    private readonly catalog: WhatsNewPublishedBatches,
    private readonly accounts: AccountCreatedAtReader,
    private readonly seen: WhatsNewSeenRepository,
    private readonly uow: UnitOfWork,
  ) {}

  execute(reader: WhatsNewReader, batchIds: readonly string[]): void {
    const startDate = startDateOf(this.accounts, reader.userId);
    if (startDate === null) return;
    const showing = new Set(visibleBatchesFor(this.catalog.published(), reader, startDate).map((b) => b.id));
    const toMark = [...new Set(batchIds)].filter((id) => showing.has(id));
    if (toMark.length === 0) return;
    this.uow.run(() => this.seen.markSeen(reader.userId, toMark));
  }
}
