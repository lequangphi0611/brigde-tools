import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

export type QueueJobState = "running" | "waiting" | "failed";
export type QueueReason = "new_issue" | "new_comment" | "edited" | "requested" | "catch_up";

/** DTO khai báo lại từ `GET /api/queue` (khớp `QueueView` phía server; web không import server). */
export interface QueueRowDto {
  readonly jobId: number;
  readonly issueId: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly projectTitle: string | null;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly state: QueueJobState;
  readonly itemCount: number;
  readonly reason: QueueReason;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly nextAttemptAt: string | null;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly lastError: string | null;
  readonly cancelling: boolean;
  /** (116, D-5) Người yêu cầu (người bấm Dịch ngay gần nhất); `name = null` khi tài khoản không còn; `null` = job của app/poll. */
  readonly requester: QueueRequesterDto | null;
  /** (116) Nguồn key của lần chạy gần nhất; `null` = chưa chạy lần nào. */
  readonly keySource: QueueKeySource | null;
}

export type QueueKeyRule = "app" | "requester";
export type QueueKeySource = "app" | "user" | "cli";

export interface QueueRequesterDto {
  readonly userId: number;
  readonly name: string | null;
  readonly keyRule: QueueKeyRule;
}

export interface QueueDto {
  readonly paused: boolean;
  readonly running: readonly QueueRowDto[];
  readonly waiting: readonly QueueRowDto[];
  readonly failed: readonly QueueRowDto[];
  /** (018) Số bản dịch đang giữ vì board tạm dừng quét, không nằm trong `waiting`; vắng ở server cũ. */
  readonly held?: number;
}

export const queueQueryKey = ["translator", "queue"] as const;

export const fetchQueue = (signal?: AbortSignal): Promise<FetchResult<QueueDto>> => getJson("/api/queue", signal, (j) => j as QueueDto);

async function postJson(url: string): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: "{}" });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
}

/** Dùng cho cả "Huỷ" và "Dừng": huỷ mọi job của issue rồi thôi theo dõi. */
export const postCancelTranslation = (issueId: string): Promise<void> => postJson(`/api/issues/${encodeURIComponent(issueId)}/cancel-translation`);
export const postRetryJob = (jobId: number): Promise<void> => postJson(`/api/queue/jobs/${jobId}/retry`);
export const postPauseQueue = (): Promise<void> => postJson("/api/queue/pause");
export const postResumeQueue = (): Promise<void> => postJson("/api/queue/resume");
