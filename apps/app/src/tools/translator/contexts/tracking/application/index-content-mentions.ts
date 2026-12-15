import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { mentionsOf } from "../domain/content.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Số content mỗi lô (mỗi lô một transaction). */
export const MENTIONS_INDEX_BATCH = 500;

/** Dòng log `[tracking] MENTIONS_INDEXED count=<n>` (105): chỉ số, không login, không nội dung. */
export function formatMentionsIndexedLine(count: number): string {
  return `[tracking] MENTIONS_INDEXED count=${count}`;
}

/**
 * Chạy bù chỉ mục mention (105, D-4): lập `Content.mentions` cho mọi content chưa có (nội dung lưu trước 105), theo lô
 * `MENTIONS_INDEX_BATCH` trong `UnitOfWork`. Idempotent: lần chạy sau không còn gì để làm. Composition root chạy một lần
 * trước khi poller chạy; in một dòng khi có content được lập chỉ mục.
 */
export class IndexContentMentions {
  constructor(
    private readonly deps: {
      readonly repository: Pick<TrackingRepository, "listContentsWithoutMentions" | "setContentMentions">;
      readonly unitOfWork: UnitOfWork;
      readonly log: (line: string) => void;
      readonly batchSize?: number;
    },
  ) {}

  /** Trả số content đã lập chỉ mục. */
  run(): number {
    const { repository, unitOfWork, log, batchSize = MENTIONS_INDEX_BATCH } = this.deps;
    let count = 0;
    for (;;) {
      const done = unitOfWork.run(() => {
        const pending = repository.listContentsWithoutMentions(batchSize);
        for (const c of pending) repository.setContentMentions(c.id, mentionsOf(c.kind, c.text));
        return pending.length;
      });
      count += done;
      if (done < batchSize) break;
    }
    if (count > 0) log(formatMentionsIndexedLine(count));
    return count;
  }
}
