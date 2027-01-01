import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import type { JobView, TranslationView } from "./status-labels.ts";
import { isAiUnavailableReason, type AiUnavailableReason } from "./translate-now.ts";

/** Hình JSON của `GET /api/issues/:id` (khớp `IssuePageView` phía server). */
export interface IssueDto {
  readonly id: string;
  readonly projectId: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly url: string | null;
  readonly closed: boolean;
  /** `false` = đã huỷ dịch (006b): app vẫn tải nội dung nhưng không tự dịch, không báo. */
  readonly listening: boolean;
  readonly contentsLoaded: boolean;
  readonly ghUpdatedAt: string;
  /** (018) Không board nào đang quét issue này từ lúc đó; `null` khi đang được quét hoặc đã rời mọi board; vắng ở server cũ. */
  readonly notScannedSince?: string | null;
  /** (230) Khác `null`: nội dung đã được dọn lúc đó, `contents` chỉ còn title. Xét trước `contentsLoaded`. Vắng ở server cũ. */
  readonly contentsCleanedAt?: string | null;
}

export interface ContentDto {
  readonly id: string;
  readonly kind: "title" | "body" | "comment";
  readonly author: string | null;
  readonly ghCreatedAt: string | null;
  readonly ghUpdatedAt: string;
  readonly source: string;
  readonly translation: TranslationView | null;
  readonly job: JobView | null;
}

export interface ReadStateDto {
  readonly unread: boolean;
  /** Mốc bản dịch mới nhất đang hiển thị; gửi làm `upTo` khi đánh dấu đã đọc. */
  readonly lastTranslatedAt: string | null;
}

/**
 * Nút Quan tâm của người xem (106; khớp `IssueInterestView` phía server): `on` = đang Quan tâm; `reasons` = lý do liên quan (109),
 * có `"assigned"` thì issue đang assign cho người xem. Chuỗi, không ràng kiểu chặt.
 */
export interface InterestDto {
  readonly on: boolean;
  readonly reasons: readonly string[];
}

export interface IssuePageDto {
  readonly issue: IssueDto;
  readonly read: ReadStateDto;
  readonly contents: readonly ContentDto[];
  /**
   * Số nội dung "Dịch ngay" sẽ đưa vào hàng đợi (011); 0 khi không có gì cần dịch hoặc issue chỉ có mốc. (116, D-7)
   * `requesterKeyProblem`: khác null chỉ khi người xem là người yêu cầu của job `failed` lỗi key (`key_rejected` | `rate_limited` |
   * `key_unavailable`); vắng ở server cũ.
   */
  readonly translateNow: { readonly count: number; readonly requesterKeyProblem?: { readonly reason: string } | null };
  /** Hàng đợi dịch (006b): `paused` toàn cục; `waiting` = issue này có job đang chờ. */
  readonly queue: { readonly paused: boolean; readonly waiting: boolean };
  /** 106: `null` khi chưa khớp GitHub login hoặc issue chỉ có mốc (không có nút); vắng ở server cũ. */
  readonly interest?: InterestDto | null;
}

export const issuePageQueryKey = (id: string) => ["translator", "issue-page", id] as const;

/** 404 từ API là "không có issue"; mọi lỗi khác (mạng, 5xx, JSON hỏng, bị huỷ do timeout) là `error`. */
export const fetchIssuePage = (id: string, signal?: AbortSignal): Promise<FetchResult<IssuePageDto>> =>
  getJson(`/api/issues/${encodeURIComponent(id)}`, signal, (j) => j as IssuePageDto);

/**
 * Một issue liên quan (cha hoặc con) trong `GET /api/issues/:id/sub-issues` (054a D-6; khớp `RelatedIssueView` phía server).
 * `in_app`: issue của app trong phạm vi người xem (mở trong app); `off_board`: thẻ ngoài board (title Nhật + link GitHub, không Status/assignee).
 */
export type RelatedIssueDto =
  | {
      readonly kind: "in_app";
      readonly id: string;
      readonly repo: string;
      readonly number: number;
      readonly url: string;
      readonly titleSource: string;
      readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
      readonly closed: boolean;
      readonly status: string | null;
      readonly assignees: readonly string[];
      readonly contentsLoaded: boolean;
      readonly subIssueCount: number | null;
    }
  | { readonly kind: "off_board"; readonly repo: string; readonly number: number; readonly url: string; readonly title: string; readonly closed: boolean };

/** Hình JSON của `GET /api/issues/:id/sub-issues` (054a D-6; khớp `IssueSubIssuesView` phía server). */
export interface IssueSubIssuesDto {
  readonly issueId: string;
  /** `null`: không có cha (hoặc chưa quan sát); `{ kind: "hidden" }`: cha ngoài phạm vi người xem (không lộ gì). */
  readonly parent: RelatedIssueDto | { readonly kind: "hidden" } | null;
  /** `null`: chưa quan sát quan hệ. `hidden`, `inaccessible` chỉ là số (không vị trí, không id). */
  readonly subIssues: {
    readonly total: number;
    readonly items: readonly RelatedIssueDto[];
    readonly hidden: number;
    readonly inaccessible: number;
  } | null;
}

/** 054b D-1: tải lại theo chủ đề `translator.issues` (vòng poll đổi quan hệ, bản dịch title của con xong). */
export const issueSubIssuesQueryKey = (id: string) => ["translator", "issue-sub-issues", id] as const;

/** `GET /api/issues/:id/sub-issues` (054a): 404 (issue không có hoặc ngoài phạm vi) là `not_found`; lỗi khác là `error`. */
export const fetchIssueSubIssues = (id: string, signal?: AbortSignal): Promise<FetchResult<IssueSubIssuesDto>> =>
  getJson(`/api/issues/${encodeURIComponent(id)}/sub-issues`, signal, (j) => j as IssueSubIssuesDto);

/** Kết quả `POST /api/issues/:id/translate-now`: đã đưa vào hàng đợi (011), hoặc (116) `409 ai_unavailable` kèm lý do. */
export type TranslateNowResult =
  | { readonly kind: "queued"; readonly queued: number }
  | { readonly kind: "ai_unavailable"; readonly reason: AiUnavailableReason };

/**
 * `POST /api/issues/:id/translate-now` (011): số nội dung vừa đưa vào hàng đợi. (116) `409 { error: "ai_unavailable", reason }` với lý do
 * đã biết → `ai_unavailable` (không phải lỗi). Ném lỗi khi mạng hỏng, status khác (kể cả 409 khác hình / lý do lạ) hoặc phản hồi sai hình.
 */
export async function postTranslateNow(id: string): Promise<TranslateNowResult> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id)}/translate-now`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}",
  });
  if (res.status === 409) {
    const json = (await res.json().catch(() => null)) as { error?: unknown; reason?: unknown } | null;
    if (json?.error === "ai_unavailable" && typeof json.reason === "string" && isAiUnavailableReason(json.reason)) return { kind: "ai_unavailable", reason: json.reason };
    throw new Error("translate-now 409");
  }
  if (!res.ok) throw new Error(`translate-now ${res.status}`);
  const json = (await res.json()) as { queued?: unknown };
  if (typeof json.queued !== "number") throw new Error("translate-now: phản hồi không hợp lệ");
  return { kind: "queued", queued: json.queued };
}

/** `POST /api/issues/:id/relisten` (006b): theo dõi lại issue đã huỷ dịch. Ném lỗi khi mạng hỏng hoặc status không phải 2xx. */
export async function postRelisten(id: string): Promise<void> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id)}/relisten`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}",
  });
  if (!res.ok) throw new Error(`relisten ${res.status}`);
}

/**
 * `PUT /api/issues/:id/interest` (106, mức `self`): Quan tâm (`true`) / Bỏ quan tâm (`false`); trả `interest` mới như trang issue.
 * Ném lỗi khi mạng hỏng, status không phải 2xx hoặc phản hồi sai hình.
 */
export async function putInterest(id: string, interested: boolean): Promise<InterestDto | null> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id)}/interest`, {
    method: "PUT",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ interested }),
  });
  if (!res.ok) throw new Error(`interest ${res.status}`);
  const json = (await res.json()) as { interest?: unknown };
  const interest = json.interest;
  if (interest === null) return null;
  if (typeof interest !== "object" || interest === undefined || typeof (interest as { on?: unknown }).on !== "boolean" || !Array.isArray((interest as { reasons?: unknown }).reasons)) {
    throw new Error("interest: phản hồi không hợp lệ");
  }
  return interest as InterestDto;
}

/** Một lần tải có thể chờ GitHub (gh tới 60 giây) nên hạn phía web dài hơn, như mở issue bằng URL (011). */
const LOAD_NEW_TIMEOUT_MS = 135_000;

/** `POST /api/issues/:id/load` (018: "Tải nội dung mới" của một issue không còn được quét). Ném khi mạng hỏng hoặc không phải 2xx. */
export async function postLoadNew(id: string): Promise<void> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id)}/load`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(LOAD_NEW_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`load ${res.status}`);
}

/** (230) "Tải lại" của issue đã dọn, cùng đường với `postLoadNew`. `unavailable`: GitHub không cho đọc issue nữa. */
export async function postReload(id: string): Promise<"ok" | "unavailable"> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id)}/load`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(LOAD_NEW_TIMEOUT_MS),
  });
  if (res.ok) return "ok";
  const error = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
  if (error === "issue_unavailable") return "unavailable";
  throw new Error(`load ${res.status}`);
}
