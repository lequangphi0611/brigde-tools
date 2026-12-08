import type { ContentChangeReason } from "../../../tools/translator/shared/events/tracking-events.ts";
import type { JobItemReason } from "../../../tools/translator/shared/events/translation-events.ts";

export type { JobItemReason };

export type JobStatus = "queued" | "running" | "failed";

/** Mã lỗi lưu ở `job.last_error`: `TranslationFailureReason` hoặc `internal` (lỗi không phải TranslationFailure). */
export type JobErrorCode = "not_configured" | "input_too_large" | "timeout" | "process_failed" | "bad_output" | "internal";

/** Mục của job (`job_content`): một `Content` cần dịch và vì sao. */
export interface JobItem {
  readonly contentId: string;
  readonly reason: JobItemReason;
}

/** Aggregate `TranslationJob` (bảng `job`): một job = một issue. Thời gian là ISO UTC từ `Clock`. */
export interface TranslationJob {
  readonly id: number;
  readonly projectId: string;
  readonly issueId: string;
  readonly status: JobStatus;
  readonly priority: number;
  readonly attempts: number;
  readonly nextAttemptAt: string | null; // null = chạy được ngay
  readonly lastError: JobErrorCode | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly startedAt: string | null;
  /** Yêu cầu huỷ (006b, ADR-0020): chỉ job `running` có giá trị; worker xoá job thay vì lưu kết quả. */
  readonly cancelRequestedAt: string | null;
  readonly items: readonly JobItem[];
}

/** Bản dịch hiện hành của một `Content` (bảng `content_translation`). */
export interface ContentTranslation {
  readonly contentId: string;
  readonly issueId: string;
  readonly sourceHash: string; // sha256 của text gốc đã gửi dịch
  readonly text: string;
  readonly model: string | null; // null nếu không gọi engine
  readonly translatedAt: string;
}

const STRENGTH: Record<JobItemReason, number> = { edited: 0, requested: 1, new_comment: 2, new_issue: 3 };

/** `reason` mạnh hơn thắng: new_issue > new_comment > requested > edited. */
export function strongerReason(a: JobItemReason, b: JobItemReason): JobItemReason {
  return STRENGTH[b] > STRENGTH[a] ? b : a;
}

/** Gộp mục theo `contentId`: giữ thứ tự xuất hiện đầu tiên, trùng thì giữ `reason` mạnh hơn. */
export function mergeJobItems(base: readonly JobItem[], incoming: readonly JobItem[]): JobItem[] {
  const merged = new Map<string, JobItem>();
  for (const item of [...base, ...incoming]) {
    const existing = merged.get(item.contentId);
    merged.set(item.contentId, existing ? { contentId: item.contentId, reason: strongerReason(existing.reason, item.reason) } : item);
  }
  return [...merged.values()];
}

/** 2 nếu có mục `requested` (người dùng đang chờ), 1 nếu có nội dung mới (sẽ có toast), 0 nếu chỉ `edited`. */
export function jobPriority(items: readonly JobItem[]): number {
  if (items.some((i) => i.reason === "requested")) return 2;
  return items.some((i) => i.reason !== "edited") ? 1 : 0;
}

/**
 * Áp một thay đổi mới (`ContentChanged`) vào job `queued`/`failed` đã có của issue. Job `failed` được mở lại:
 * `queued`, `attempts = 0`, chạy ngay, giữ `lastError` tới lần chạy sau (trừ `input_too_large`: chỉ giữ mục mới). `createdAt` giữ nguyên.
 */
export function applyChange(job: TranslationJob, incoming: readonly JobItem[], occurredAt: string): TranslationJob {
  if (job.status === "running") throw new Error("job running không bị sửa");
  const reopened = job.status === "failed";
  // Mục của job `input_too_large` không đi theo thay đổi mới (nó sẽ lại quá dài và chặn các thay đổi sau); chờ 011.
  const dropOld = reopened && job.lastError === "input_too_large";
  const items = dropOld ? mergeJobItems([], incoming) : mergeJobItems(job.items, incoming);
  return {
    ...job,
    items,
    priority: jobPriority(items),
    updatedAt: occurredAt,
    ...(reopened ? { status: "queued" as const, attempts: 0, nextAttemptAt: null } : {}),
    ...(dropOld ? { lastError: null } : {}),
  };
}

/**
 * Áp yêu cầu Dịch ngay vào job `queued`/`failed` đã có của issue. Mục được chọn ghi `reason = requested` (ghi đè reason cũ
 * của cùng `contentId`); mục khác giữ nguyên, kể cả của job `input_too_large`; riêng job `failed` mở lại thì mọi mục `new_issue`/`new_comment` thành `requested` (không toast). Job `failed` được mở lại: `queued`,
 * `attempts = 0`, chạy ngay, `lastError = null` (để UI hiện "Đang chờ dịch", không phải "thử lại lúc"). `createdAt` giữ nguyên.
 */
export function applyRequest(job: TranslationJob, contentIds: readonly string[], occurredAt: string): TranslationJob {
  if (job.status === "running") throw new Error("job running không bị sửa");
  const chosen = new Set(contentIds);
  const reopened = job.status === "failed";
  // Job `failed` mở lại bởi Dịch ngay không được toast (Câu 7), kể cả mục không được chọn (vd. body rỗng của issue mới):
  // mọi mục mang `new_issue`/`new_comment` thành `requested`. `edited` giữ nguyên (không toast).
  const kept = job.items.map((i) =>
    chosen.has(i.contentId) || (reopened && i.reason !== "edited") ? { contentId: i.contentId, reason: "requested" as const } : i,
  );
  const have = new Set(job.items.map((i) => i.contentId));
  const added = contentIds.filter((id, n) => !have.has(id) && contentIds.indexOf(id) === n).map((contentId) => ({ contentId, reason: "requested" as const }));
  const items = [...kept, ...added];
  return {
    ...job,
    items,
    priority: jobPriority(items),
    updatedAt: occurredAt,
    ...(reopened ? { status: "queued" as const, attempts: 0, nextAttemptAt: null, lastError: null } : {}),
  };
}

const later = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : Date.parse(a) >= Date.parse(b) ? a : b);

/**
 * Gộp job vừa được trả về `queued` (thử lại hoặc khôi phục) vào job `queued` đã có của cùng issue:
 * hợp mục, `attempts` lớn hơn, `nextAttemptAt` muộn hơn, `priority` tính lại.
 */
export function mergeRetried(target: TranslationJob, retried: TranslationJob, now: string): TranslationJob {
  const items = mergeJobItems(target.items, retried.items);
  return {
    ...target,
    items,
    priority: jobPriority(items),
    attempts: Math.max(target.attempts, retried.attempts),
    nextAttemptAt: later(target.nextAttemptAt, retried.nextAttemptAt),
    lastError: retried.lastError ?? target.lastError,
    updatedAt: now,
  };
}

/**
 * Job vừa thành `failed` mà issue đã có job `queued`: mục lỗi được thử lại cùng thay đổi mới, nên gộp vào job `queued`
 * (giữ `attempts`, `nextAttemptAt` của nó: thay đổi mới là một cơ hội mới) và ghi `lastError`.
 */
export function mergeFailed(target: TranslationJob, failed: TranslationJob, now: string): TranslationJob {
  const items = mergeJobItems(target.items, failed.items);
  return { ...target, items, priority: jobPriority(items), lastError: failed.lastError ?? target.lastError, updatedAt: now };
}
