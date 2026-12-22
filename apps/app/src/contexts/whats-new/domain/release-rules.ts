import { type WhatsNewBatch, type WhatsNewEntry, type WhatsNewStoryDraft, hasNote } from "./whats-new.ts";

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

/** Câu cố định của Dòng sửa lỗi gộp (124, D-1; GATE 1 epic điểm 5): mọi lỗi đã sửa trong một đợt gộp thành đúng câu này. */
export const WHATS_NEW_FIX_LINE_TEXT = "Sửa một số lỗi.";

/**
 * Dòng sửa lỗi gộp (124, D-1): từ các mục `kind: "fix"` trong `entries` (mục khác bỏ qua). Không có → `null`. Có → một mục `fix`
 * với câu `WHATS_NEW_FIX_LINE_TEXT`; `tool` = tool chung nếu mọi mục sửa lỗi cùng tool, không thì `app`; `audience` = `admin` nếu
 * mọi mục sửa lỗi là admin, không thì `everyone`.
 */
export function mergedFixEntry(entries: readonly WhatsNewEntry[]): WhatsNewEntry | null {
  const fixes = entries.filter((e) => e.kind === "fix");
  const first = fixes[0];
  if (first === undefined) return null;
  return {
    tool: fixes.every((e) => e.tool === first.tool) ? first.tool : "app",
    audience: fixes.every((e) => e.audience === "admin") ? "admin" : "everyone",
    kind: "fix",
    text: WHATS_NEW_FIX_LINE_TEXT,
  };
}

/** Mục tính năng chờ gom, kèm số story của nó. */
export interface WhatsNewGatherFeature extends WhatsNewEntry {
  readonly story: string;
}

/** Đầu vào gom tất định (124, D-1): story chưa phát hành, mục tính năng của chúng, Dòng sửa lỗi gộp. */
export interface WhatsNewGatherPlan {
  readonly stories: readonly string[];
  readonly features: readonly WhatsNewGatherFeature[];
  readonly fixLine: WhatsNewEntry | null;
}

/**
 * Gom Đợt phát hành, phần tất định (124, D-1): `stories` = `unreleasedStories` (thứ tự nháp); `features` = mọi mục `feature` của
 * các story đó kèm `story`, giữ thứ tự; `fixLine` = `mergedFixEntry` trên mọi mục của các story đó. Câu chữ của đợt do agent gom viết.
 */
export function whatsNewGatherPlan(drafts: readonly WhatsNewStoryDraft[], batches: readonly WhatsNewBatch[]): WhatsNewGatherPlan {
  const stories = unreleasedStories(drafts, batches);
  const pending = new Set(stories);
  const entries: WhatsNewGatherFeature[] = [];
  for (const d of drafts) {
    if (!pending.has(d.story) || !hasNote(d.draft)) continue;
    for (const e of d.draft.entries) entries.push({ story: d.story, ...e });
  }
  return {
    stories,
    features: entries.filter((e) => e.kind === "feature"),
    fixLine: mergedFixEntry(entries),
  };
}
