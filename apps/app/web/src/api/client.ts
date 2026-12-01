import type { IssuePageDto, IssueRowDto } from "./types.ts";

export type FetchResult<T> = { readonly kind: "ok"; readonly data: T } | { readonly kind: "not_found" } | { readonly kind: "error" };

async function getJson<T>(url: string, pick: (json: unknown) => T): Promise<FetchResult<T>> {
  try {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", data: pick(await res.json()) };
  } catch {
    return { kind: "error" };
  }
}

/** 404 từ API là "không có issue"; mọi lỗi khác (mạng, 5xx, JSON hỏng) là `error`. */
export const fetchIssuePage = (id: string): Promise<FetchResult<IssuePageDto>> =>
  getJson(`/api/issues/${encodeURIComponent(id)}`, (j) => j as IssuePageDto);

export const fetchIssueList = (): Promise<FetchResult<readonly IssueRowDto[]>> =>
  getJson("/api/issues", (j) => (j as { issues: IssueRowDto[] }).issues);
