import { type WhatsNewBatch, type WhatsNewStoryDraft, hasNote } from "./whats-new.ts";

/**
 * Chưa phát hành (122, D-3; ADR-0059 mục 3): số story của các nháp có ghi chú không nằm trong `stories` của bất kỳ đợt nào
 * (kể cả đợt `publish: false`: bỏ qua cũng là đã xử lý). Nháp không có note không bao giờ chưa phát hành. Giữ thứ tự của `drafts`.
 */
export function unreleasedStories(drafts: readonly WhatsNewStoryDraft[], batches: readonly WhatsNewBatch[]): string[] {
  const batched = new Set(batches.flatMap((b) => b.stories));
  return drafts.filter((d) => hasNote(d.draft) && !batched.has(d.story)).map((d) => d.story);
}

/** Một vấn đề kiểm chéo: `batchIds` = các đợt liên quan (rỗng khi vấn đề chỉ ở nháp), `message` nêu id đợt và số story. */
export interface WhatsNewReferenceProblem {
  readonly story: string;
  readonly batchIds: readonly string[];
  readonly message: string;
}

/**
 * Kiểm chéo nháp ↔ đợt (122, D-4): mỗi story trong đợt phải có nháp có ghi chú; một story nằm trong tối đa một đợt;
 * không hai nháp cùng số story. Trả danh sách vấn đề (rỗng = đúng), không ném.
 */
export function batchReferenceProblems(drafts: readonly WhatsNewStoryDraft[], batches: readonly WhatsNewBatch[]): WhatsNewReferenceProblem[] {
  const problems: WhatsNewReferenceProblem[] = [];

  const draftCount = new Map<string, number>();
  for (const d of drafts) draftCount.set(d.story, (draftCount.get(d.story) ?? 0) + 1);
  for (const [story, n] of draftCount) if (n > 1) problems.push({ story, batchIds: [], message: `story "${story}" có ${n} nháp (số story mơ hồ)` });

  const draftOf = new Map(drafts.map((d) => [d.story, d.draft]));
  const batchesOf = new Map<string, string[]>();
  for (const b of batches) {
    for (const story of new Set(b.stories)) {
      const draft = draftOf.get(story);
      if (draft === undefined) problems.push({ story, batchIds: [b.id], message: `đợt ${b.id}: story "${story}" không có nháp` });
      else if (!hasNote(draft)) problems.push({ story, batchIds: [b.id], message: `đợt ${b.id}: story "${story}" là nháp không có note, không có ghi chú để gom` });
      batchesOf.set(story, [...(batchesOf.get(story) ?? []), b.id]);
    }
  }
  for (const [story, ids] of batchesOf) if (ids.length > 1) problems.push({ story, batchIds: ids, message: `story "${story}" nằm trong nhiều đợt: ${ids.join(", ")}` });

  return problems;
}
