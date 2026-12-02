import type { JobView, TranslationView } from "../lib/status-labels.ts";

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

/** Hình JSON của một dòng `GET /api/issues`. */
export interface IssueRowDto {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly closed: boolean;
  readonly ghUpdatedAt: string;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
}
