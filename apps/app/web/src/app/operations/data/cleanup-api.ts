/** DTO khai báo lại từ `/api/issue-cleanup*` (230, mục "Hợp đồng API"; web không import server). Giờ là ISO UTC, dung lượng là byte. */
import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";
import { REQUEST_TIMEOUT_MS } from "../../../shared/api/polled.ts";

export interface CleanupRuleDto {
  readonly afterDays: number;
  readonly enabledAt: string;
  /** `null`: tài khoản không còn. */
  readonly enabledBy: string | null;
  /** `false`: bật trước 231, bộ đệm chưa được dọn. */
  readonly includesCache: boolean;
}

export interface CleanupRunDto {
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly cleaned: number;
  readonly bytes: number;
  readonly cacheEntries: number;
  readonly cacheBytes: number;
  readonly unconfirmed: number;
  /** Khác `null`: lượt dở, giờ sau app làm lại. */
  readonly githubFailed: string | null;
}

export interface CleanupViewDto {
  /** `null`: đang tắt. */
  readonly rule: CleanupRuleDto | null;
  readonly days: { readonly min: number; readonly max: number; readonly suggested: number };
  readonly running: boolean;
  readonly cleanedIssues: number;
  readonly lastRun: CleanupRunDto | null;
}

export type KeptReason = "pinned" | "interested" | "unread" | "involved" | "updated" | "used" | "translating";

export interface CleanupIssueDto {
  readonly id: string;
  readonly repo: string;
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly titleTranslation: string | null;
  readonly closedSince: string;
  readonly bytes: number;
  readonly askGitHub: boolean;
}

export interface CleanupPreviewDto {
  readonly afterDays: number;
  readonly previewId: string;
  readonly issues: readonly CleanupIssueDto[];
  readonly bytes: number;
  readonly cache: { readonly entries: number; readonly bytes: number };
  readonly kept: Readonly<Record<KeptReason, number>>;
}

export const cleanupQueryKey = ["admin", "issue-cleanup"] as const;
export const cleanupPreviewQueryKey = (days: number) => ["admin", "issue-cleanup-preview", days] as const;

const asView = (json: unknown): CleanupViewDto => {
  const view = json as CleanupViewDto;
  if (typeof view.running !== "boolean" || typeof view.days?.suggested !== "number" || view.rule === undefined) throw new Error("issue-cleanup: sai dạng");
  return view;
};

export const fetchCleanup = (signal: AbortSignal): Promise<FetchResult<CleanupViewDto>> => getJson("/api/issue-cleanup", signal, asView);

export const fetchCleanupPreview = (days: number, signal: AbortSignal): Promise<FetchResult<CleanupPreviewDto>> =>
  getJson(`/api/issue-cleanup/preview?days=${days}`, signal, (json) => {
    const preview = json as CleanupPreviewDto;
    if (typeof preview.previewId !== "string" || !Array.isArray(preview.issues) || preview.kept === undefined) throw new Error("issue-cleanup preview: sai dạng");
    return preview;
  });

export type CleanupChange = { readonly enabled: false } | { readonly enabled: true; readonly afterDays: number; readonly previewId?: string };

export type CleanupSaved =
  | { readonly kind: "saved"; readonly view: CleanupViewDto }
  | { readonly kind: "preview_required" }
  | { readonly kind: "preview_outdated" };

/** `PUT /api/issue-cleanup`. Hai mã 409 là câu trả lời, không phải lỗi; còn lại thì ném. */
export async function putCleanup(change: CleanupChange): Promise<CleanupSaved> {
  const res = await fetch("/api/issue-cleanup", {
    method: "PUT",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(change),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 409) {
    const error = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
    if (error === "preview_required" || error === "preview_outdated") return { kind: error };
  }
  if (!res.ok) throw new Error(`issue-cleanup ${res.status}`);
  return { kind: "saved", view: asView(await res.json()) };
}
