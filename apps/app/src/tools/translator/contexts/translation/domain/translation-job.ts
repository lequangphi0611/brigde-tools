import type { ContentChangeReason } from "../../../shared/events/tracking-events.ts";
import type { JobItemReason } from "../../../shared/events/translation-events.ts";

export type { JobItemReason };

export type JobStatus = "queued" | "running" | "failed";

/**
 * Mã lỗi lưu ở `job.last_error`: `TranslationFailureReason`, `internal` (lỗi không phải TranslationFailure), hoặc (116, ADR-0054) một
 * **lỗi key của job** (`JobKeyErrorCode`).
 */
export type JobErrorCode =
  | "not_configured"
  | "input_too_large"
  | "output_too_large"
  | "timeout"
  | "process_failed"
  | "bad_output"
  | "internal"
  | JobKeyErrorCode;

/**
 * Lỗi key của job (116, D-6): `key_rejected` (LiteLLM từ chối key: 401/403), `rate_limited` (key bị giới hạn hoặc hết hạn mức: 429),
 * `key_unavailable` (lúc chạy, luật key của người yêu cầu không cho key nào). Không bao giờ cộng lượt thử.
 */
export type JobKeyErrorCode = "key_rejected" | "rate_limited" | "key_unavailable";

const KEY_ERROR_CODES: ReadonlySet<string> = new Set<JobKeyErrorCode>(["key_rejected", "rate_limited", "key_unavailable"]);

/** (116) Mã có phải lỗi key của job không. */
export function isKeyErrorCode(code: JobErrorCode | null): code is JobKeyErrorCode {
  return code !== null && KEY_ERROR_CODES.has(code);
}

/**
 * Luật key của job (116, ADR-0054): cố định lúc bấm Dịch ngay. `app` = job của app (radio + key app, ADR-0042: Dịch ngay của admin,
 * "Dịch lại" ở Hàng đợi); `requester` = luật key chung của người yêu cầu (tính năng `member-translate`).
 */
export type JobKeyRule = "app" | "requester";

/** Người yêu cầu job (116): người bấm Dịch ngay gần nhất đã thêm mục. `userId` là id tài khoản (chuỗi mờ với Identity, không FK). */
export interface TranslationRequester {
  readonly userId: number;
  readonly keyRule: JobKeyRule;
}

/** Nguồn key của một lần chạy job (116): `user` = key riêng của người yêu cầu, `app` = key của app hoặc key chung, `cli` = Claude CLI. */
export type JobKeySource = "app" | "user" | "cli";

/** (116) Cùng người yêu cầu (cùng tài khoản, cùng luật key); `null` chỉ bằng `null`. */
export function sameRequester(a: TranslationRequester | null, b: TranslationRequester | null): boolean {
  return a === null || b === null ? a === b : a.userId === b.userId && a.keyRule === b.keyRule;
}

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
  /** (222) Chạy được từ lúc nào, để đo thời gian chờ tới lượt: lúc vào hàng, lúc job lỗi được mở lại, hoặc giờ hẹn thử lại. Không ảnh hưởng thứ tự lấy job. */
  readonly waitingSince: string;
  readonly lastError: JobErrorCode | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly startedAt: string | null;
  /** Yêu cầu huỷ (006b, ADR-0020): chỉ job `running` có giá trị; worker xoá job thay vì lưu kết quả. */
  readonly cancelRequestedAt: string | null;
  /** (116) Người yêu cầu: người bấm Dịch ngay gần nhất đã thêm mục; null = job của app/poll. */
  readonly requester: TranslationRequester | null;
  /** (116) Nguồn key của lần chạy gần nhất; null = chưa chạy lần nào. Ghi khi một lần chạy chọn engine. */
  readonly lastKeySource: JobKeySource | null;
  /**
   * (018) Không board nào đang quét issue này: job chờ thì worker không lấy, job đang dịch mà lỗi thì về chờ cũng không chạy lại. Vắng = không giữ.
   * Giữ hay thả không đổi `status`.
   */
  readonly held?: boolean;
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

const STRENGTH: Record<JobItemReason, number> = { catch_up: -1, edited: 0, requested: 1, new_comment: 2, new_issue: 3 };

/** `reason` mạnh hơn thắng: new_issue > new_comment > requested > edited > catch_up. */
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

/** 2 nếu có mục `requested` (người dùng đang chờ), 1 nếu có nội dung mới (sẽ có toast), 0 nếu có `edited`, -1 nếu chỉ dịch bù (018: không chen trước việc mới). */
export function jobPriority(items: readonly JobItem[]): number {
  if (items.some((i) => i.reason === "requested")) return 2;
  if (items.some((i) => i.reason === "new_issue" || i.reason === "new_comment")) return 1;
  return items.some((i) => i.reason === "edited") ? 0 : -1;
}

/**
 * (018) Thả job đang giữ: mục của app thành dịch bù (không toast, không chưa đọc), thời gian chờ tính lại từ `now`. Job không bị giữ trả nguyên.
 * Mọi đường đưa job đang giữ chạy lại đều qua đây.
 */
export function releaseJob(job: TranslationJob, now: string): TranslationJob {
  if (!job.held) return job;
  const items = job.items.map((i) => (i.reason === "requested" ? i : { contentId: i.contentId, reason: "catch_up" as const }));
  return { ...job, held: false, items, priority: jobPriority(items), waitingSince: later(now, job.nextAttemptAt) ?? now };
}

/**
 * Áp một thay đổi mới (`ContentChanged`) vào job `queued`/`failed` đã có của issue. Job `failed` được mở lại:
 * `queued`, `attempts = 0`, chạy ngay, giữ `lastError` tới lần chạy sau (trừ `input_too_large`: chỉ giữ mục mới). `createdAt` giữ nguyên.
 * (116) Người yêu cầu và `lastKeySource` giữ nguyên (poll là việc của app, không ghi người yêu cầu); riêng job `failed` vì lỗi key
 * (`isKeyErrorCode`) mở lại thì **bỏ người yêu cầu** (thành job của app) và đặt `lastKeySource = null`: một key hỏng của người yêu cầu
 * không chặn bản dịch của issue. (018) Job đang giữ được thả: nội dung mới tới nghĩa là issue đang được quét, hoặc có người vừa mở nó.
 */
export function applyChange(current: TranslationJob, incoming: readonly JobItem[], occurredAt: string): TranslationJob {
  const job = releaseJob(current, occurredAt);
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
    ...(reopened ? { status: "queued" as const, attempts: 0, nextAttemptAt: null, waitingSince: occurredAt } : {}),
    ...(dropOld ? { lastError: null } : {}),
    // Bỏ cả nguồn key của lần chạy trước (key riêng của người cũ): Hàng đợi hiện "Chưa chọn key" tới lần chạy kế tiếp.
    ...(reopened && isKeyErrorCode(job.lastError) ? { requester: null, lastKeySource: null } : {}),
  };
}

/**
 * Áp yêu cầu Dịch ngay vào job `queued`/`failed` đã có của issue. Mục được chọn ghi `reason = requested` (ghi đè reason cũ
 * của cùng `contentId`); mục khác giữ nguyên, kể cả của job `input_too_large`; riêng job `failed` mở lại thì mọi mục `new_issue`/`new_comment` thành `requested` (không toast). Job `failed` được mở lại: `queued`,
 * `attempts = 0`, chạy ngay, `lastError = null` (để UI hiện "Đang chờ dịch", không phải "thử lại lúc"). `createdAt` giữ nguyên.
 * (116) Có ít nhất một mục được chọn → người yêu cầu = người bấm (ghi đè người cũ: "người bấm gần nhất"); đổi người yêu cầu thì
 * `lastKeySource = null` (nguồn key của lần chạy trước thuộc người cũ, Hàng đợi hiện "Chưa chọn key" tới lần chạy kế).
 */
export function applyRequest(current: TranslationJob, contentIds: readonly string[], occurredAt: string, requester: TranslationRequester): TranslationJob {
  const job = releaseJob(current, occurredAt);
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
    requester: contentIds.length > 0 ? requester : job.requester,
    ...(contentIds.length > 0 && !sameRequester(job.requester, requester) ? { lastKeySource: null } : {}),
    ...(reopened ? { status: "queued" as const, attempts: 0, nextAttemptAt: null, lastError: null, waitingSince: occurredAt } : {}),
  };
}

const later = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : Date.parse(a) >= Date.parse(b) ? a : b);

/** (018) Hai job của một issue gộp lại thì chỉ còn giữ khi cả hai đang giữ: job kia có thể có mục người dùng đang chờ. */
const heldTogether = (a: TranslationJob, b: TranslationJob, now: string): [TranslationJob, TranslationJob] => (a.held && b.held ? [a, b] : [releaseJob(a, now), releaseJob(b, now)]);

/**
 * Gộp job vừa được trả về `queued` (thử lại hoặc khôi phục) vào job `queued` đã có của cùng issue:
 * hợp mục, `attempts` lớn hơn, `nextAttemptAt` muộn hơn, `priority` tính lại. (116) Người yêu cầu của job đích nếu có, không thì
 * của job trả về; `lastKeySource` của job đích.
 */
export function mergeRetried(into: TranslationJob, back: TranslationJob, now: string): TranslationJob {
  const [target, retried] = heldTogether(into, back, now);
  const items = mergeJobItems(target.items, retried.items);
  return {
    ...target,
    items,
    priority: jobPriority(items),
    attempts: Math.max(target.attempts, retried.attempts),
    nextAttemptAt: later(target.nextAttemptAt, retried.nextAttemptAt),
    waitingSince: later(target.waitingSince, retried.nextAttemptAt) ?? target.waitingSince,
    lastError: retried.lastError ?? target.lastError,
    requester: target.requester ?? retried.requester,
    updatedAt: now,
  };
}

/**
 * Job vừa thành `failed` mà issue đã có job `queued`: mục lỗi được thử lại cùng thay đổi mới, nên gộp vào job `queued`
 * (giữ `attempts`, `nextAttemptAt` của nó: thay đổi mới là một cơ hội mới) và ghi `lastError`. (116) Người yêu cầu như `mergeRetried`,
 * trừ khi job trả về lỗi key (`isKeyErrorCode`: key riêng của người yêu cầu hỏng hoặc luật key không cho key): người yêu cầu của nó bị
 * bỏ (như `applyChange` mở lại job lỗi key), job đích giữ người yêu cầu của chính nó (null = job của app; có người bấm trong lúc chạy =
 * "người bấm gần nhất"). `lastKeySource` của job đích.
 */
export function mergeFailed(into: TranslationJob, back: TranslationJob, now: string): TranslationJob {
  const [target, failed] = heldTogether(into, back, now);
  const items = mergeJobItems(target.items, failed.items);
  return {
    ...target,
    items,
    priority: jobPriority(items),
    lastError: failed.lastError ?? target.lastError,
    requester: isKeyErrorCode(failed.lastError) ? target.requester : (target.requester ?? failed.requester),
    updatedAt: now,
  };
}
