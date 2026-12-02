import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import type { JobView, TranslationView } from "./status-labels.ts";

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

export interface IssuePageDto {
  readonly issue: IssueDto;
  readonly read: ReadStateDto;
  readonly contents: readonly ContentDto[];
  /** Số nội dung "Dịch ngay" sẽ đưa vào hàng đợi (011); 0 khi không có gì cần dịch hoặc issue chỉ có mốc. */
  readonly translateNow: { readonly count: number };
  /** Hàng đợi dịch (006b): `paused` toàn cục; `waiting` = issue này có job đang chờ. */
  readonly queue: { readonly paused: boolean; readonly waiting: boolean };
}

export const issuePageQueryKey = (id: string) => ["translator", "issue-page", id] as const;

/** 404 từ API là "không có issue"; mọi lỗi khác (mạng, 5xx, JSON hỏng, bị huỷ do timeout) là `error`. */
export const fetchIssuePage = (id: string, signal?: AbortSignal): Promise<FetchResult<IssuePageDto>> =>
  getJson(`/api/issues/${encodeURIComponent(id)}`, signal, (j) => j as IssuePageDto);

/** `POST /api/issues/:id/translate-now` (011): số nội dung vừa đưa vào hàng đợi. Ném lỗi khi mạng hỏng hoặc status không phải 2xx. */
export async function postTranslateNow(id: string): Promise<{ readonly queued: number }> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id)}/translate-now`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}",
  });
  if (!res.ok) throw new Error(`translate-now ${res.status}`);
  const json = (await res.json()) as { queued?: unknown };
  if (typeof json.queued !== "number") throw new Error("translate-now: phản hồi không hợp lệ");
  return { queued: json.queued };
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
