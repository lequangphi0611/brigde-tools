import type { IssuePageDto, IssueRowDto } from "./types.ts";

export type FetchResult<T> = { readonly kind: "ok"; readonly data: T } | { readonly kind: "not_found" } | { readonly kind: "error" };

async function getJson<T>(url: string, signal: AbortSignal | undefined, pick: (json: unknown) => T): Promise<FetchResult<T>> {
  try {
    const res = await fetch(url, { headers: { accept: "application/json" }, ...(signal ? { signal } : {}) });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", data: pick(await res.json()) };
  } catch {
    return { kind: "error" };
  }
}

/** 404 từ API là "không có issue"; mọi lỗi khác (mạng, 5xx, JSON hỏng, bị huỷ do timeout) là `error`. */
export const fetchIssuePage = (id: string, signal?: AbortSignal): Promise<FetchResult<IssuePageDto>> =>
  getJson(`/api/issues/${encodeURIComponent(id)}`, signal, (j) => j as IssuePageDto);

export const fetchIssueList = (signal?: AbortSignal): Promise<FetchResult<readonly IssueRowDto[]>> =>
  getJson("/api/issues", signal, (j) => (j as { issues: IssueRowDto[] }).issues);
