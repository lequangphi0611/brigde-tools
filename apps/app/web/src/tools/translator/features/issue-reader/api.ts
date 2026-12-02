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
