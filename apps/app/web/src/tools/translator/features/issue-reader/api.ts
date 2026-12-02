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

export interface IssuePageDto {
  readonly issue: IssueDto;
  readonly contents: readonly ContentDto[];
}

export const issuePageQueryKey = (id: string) => ["translator", "issue-page", id] as const;

/** 404 từ API là "không có issue"; mọi lỗi khác (mạng, 5xx, JSON hỏng, bị huỷ do timeout) là `error`. */
export const fetchIssuePage = (id: string, signal?: AbortSignal): Promise<FetchResult<IssuePageDto>> =>
  getJson(`/api/issues/${encodeURIComponent(id)}`, signal, (j) => j as IssuePageDto);
