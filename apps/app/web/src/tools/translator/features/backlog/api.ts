import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { toLoadErrorCode, type LoadErrorCode } from "./backlog-labels.ts";

export type BacklogState = "open" | "closed" | "all";

export interface BacklogProjectDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

/** Hình JSON của một dòng `GET /api/backlog` (khớp `BacklogRow` phía server; web không import server). */
export interface BacklogRowDto {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly url: string | null;
  readonly titleSource: string | null;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly updatedAt: string;
  readonly closedOnBoard: boolean;
  readonly contentsLoaded: boolean;
  readonly listening: boolean;
}

export interface BacklogDto {
  readonly projects: readonly BacklogProjectDto[];
  /** `addedByMe` (120a D-7): người xem là người thêm board (nút "Gỡ board" của member, UI-6). */
  readonly project: (BacklogProjectDto & { readonly lastPolledAt: string | null; readonly addedByMe?: boolean }) | null;
  readonly state: BacklogState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly total: number;
  readonly rows: readonly BacklogRowDto[];
  /** Từ khoá đã chuẩn hoá mà server dùng (echo). */
  readonly filter: { readonly q: string | null };
}

export const backlogQueryKeyBase = ["translator", "backlog"] as const;
export const backlogQueryKey = (project: number | undefined, state: BacklogState, q: string) => [...backlogQueryKeyBase, project ?? null, state, q] as const;

export const fetchBacklog = (project: number | undefined, state: BacklogState, q: string, signal?: AbortSignal): Promise<FetchResult<BacklogDto>> => {
  const qs = new URLSearchParams({ state });
  if (project !== undefined) qs.set("project", String(project));
  if (q !== "") qs.set("q", q);
  return getJson(`/api/backlog?${qs.toString()}`, signal, (j) => j as BacklogDto);
};

export type LoadIssueResult =
  | { readonly kind: "opened"; readonly issueId: string }
  | { readonly kind: "failed"; readonly code: LoadErrorCode; readonly reason?: string };

/** Một lần tải có thể chờ GitHub (gh tới 60 giây) nên timeout phía web dài hơn (như `open-by-url`). */
export const LOAD_ISSUE_TIMEOUT_MS = 135_000;

/** `POST /api/issues/:id/load`. Không bao giờ ném: lỗi mạng/timeout/status lạ là `unknown`. */
export async function postLoadIssue(issueId: string): Promise<LoadIssueResult> {
  let res: Response;
  try {
    res = await fetch(`/api/issues/${encodeURIComponent(issueId)}/load`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(LOAD_ISSUE_TIMEOUT_MS),
    });
  } catch {
    return { kind: "failed", code: "unknown" };
  }
  let json: { issueId?: unknown; error?: unknown; reason?: unknown } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    // body không phải JSON: xử lý theo status
  }
  if (res.ok) return typeof json.issueId === "string" ? { kind: "opened", issueId: json.issueId } : { kind: "failed", code: "unknown" };
  const code = toLoadErrorCode(json.error);
  return typeof json.reason === "string" && code === "github_failed" ? { kind: "failed", code, reason: json.reason } : { kind: "failed", code };
}
