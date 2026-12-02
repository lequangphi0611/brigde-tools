import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** Hình JSON của một dòng `GET /api/issues`. */
export interface IssueRowDto {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly closed: boolean;
  readonly ghUpdatedAt: string;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly unread: boolean;
  readonly lastTranslatedAt: string | null;
}

export const issueListQueryKey = ["translator", "issue-list"] as const;

export const fetchIssueList = (signal?: AbortSignal): Promise<FetchResult<readonly IssueRowDto[]>> =>
  getJson("/api/issues", signal, (j) => (j as { issues: IssueRowDto[] }).issues);
