import type { BoardScanDto } from "../../shared/board-scan.ts";
import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { toLoadErrorCode, type LoadErrorCode } from "./backlog-labels.ts";

export type BacklogState = "open" | "closed" | "all";

export interface BacklogProjectDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  /** (018) Trạng thái quét; vắng ở server cũ. */
  readonly scan?: BoardScanDto;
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
  /** 134: Status trên board này; `null` = không có. */
  readonly status: string | null;
  /** 134: người được assign đã biết; `null` = không biết. */
  readonly assignees: readonly string[] | null;
  /** 135: label của issue (thứ tự GitHub); `null` = chưa biết. */
  readonly labels: readonly string[] | null;
}

/** 135: bộ lọc đã lưu (khớp `SavedBacklogFilter` phía server). */
export interface SavedFilterDto {
  readonly state: BacklogState;
  readonly statuses: readonly string[];
  readonly labels: readonly string[];
  readonly unassigned: boolean;
  readonly claimable: boolean;
}

export interface BacklogDto {
  readonly projects: readonly BacklogProjectDto[];
  /** `addedByMe` (120a D-7): người xem là người thêm board (nút "Gỡ board" của member, UI-6). */
  readonly project: (BacklogProjectDto & { readonly lastPolledAt: string | null; readonly addedByMe?: boolean }) | null;
  readonly state: BacklogState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly total: number;
  readonly rows: readonly BacklogRowDto[];
  /** Bộ lọc hiệu lực mà server dùng (echo); (134) `view = "claimable"` thì `statuses` là tập đã lưu. */
  readonly filter: { readonly q: string | null; readonly statuses: readonly string[]; readonly labels: readonly string[]; readonly unassigned: boolean; readonly view: "claimable" | null };
  /** 134: chip Status (tên + số sau tìm, chưa assign ai, trạng thái). */
  readonly statusOptions: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  /** 134: tập Status "có thể nhận" của người xem cho board; `[]` = chưa chọn. */
  readonly claimableStatuses: readonly string[];
  /** 135: chip label (tên + số nếu thêm label đó). */
  readonly labelOptions: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  /** 135: bộ lọc đã lưu của người xem cho board; `null` = chưa lưu. */
  readonly savedFilter: SavedFilterDto | null;
}

/** Bộ lọc gửi lên server (134, 135). */
export interface BacklogRequest {
  readonly state: BacklogState;
  readonly q: string;
  readonly statuses: readonly string[];
  readonly labels: readonly string[];
  readonly unassigned: boolean;
  readonly claimable: boolean;
}

export const backlogQueryKeyBase = ["translator", "backlog"] as const;
export const backlogQueryKey = (project: number | undefined, f: BacklogRequest) =>
  [...backlogQueryKeyBase, project ?? null, f.state, f.q, [...f.statuses], [...f.labels], f.unassigned, f.claimable] as const;

export const fetchBacklog = (project: number | undefined, f: BacklogRequest, signal?: AbortSignal): Promise<FetchResult<BacklogDto>> => {
  const qs = new URLSearchParams({ state: f.state });
  if (project !== undefined) qs.set("project", String(project));
  if (f.q !== "") qs.set("q", f.q);
  for (const s of f.statuses) qs.append("status", s);
  for (const l of f.labels) qs.append("label", l);
  if (f.unassigned) qs.set("assignee", "none");
  if (f.claimable) qs.set("view", "claimable");
  return getJson(`/api/backlog?${qs.toString()}`, signal, (j) => j as BacklogDto);
};

/** `PUT /api/backlog/claimable-statuses` (134). Không ném: lỗi mạng, status lạ, 404 đều là `failed`. */
export async function putClaimableStatuses(project: number, statuses: readonly string[]): Promise<{ readonly ok: true; readonly statuses: readonly string[] } | { readonly ok: false }> {
  try {
    const res = await fetch("/api/backlog/claimable-statuses", {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ project, statuses }),
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as { statuses?: unknown };
    return Array.isArray(json.statuses) ? { ok: true, statuses: json.statuses.filter((x): x is string => typeof x === "string") } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/**
 * `GET /api/backlog/saved-filter` (135): bộ lọc đã lưu của người xem cho project đang xem. Không ném: lỗi mạng, status lạ, JSON sai hình
 * đều là `null` (fail open: ở lại URL như cũ).
 */
export async function fetchSavedFilter(): Promise<SavedFilterDto | null> {
  try {
    const res = await fetch("/api/backlog/saved-filter", { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const json = (await res.json()) as { filter?: unknown };
    return isSavedFilterDto(json.filter) ? json.filter : null;
  } catch {
    return null;
  }
}

/** `PUT /api/backlog/saved-filter` (135); `filter = null` bỏ bộ lọc đã lưu. Không ném: lỗi mạng, status lạ, 404 đều là `{ ok: false }`. */
export async function putSavedFilter(project: number, filter: SavedFilterDto | null): Promise<{ readonly ok: true; readonly filter: SavedFilterDto | null } | { readonly ok: false }> {
  try {
    const res = await fetch("/api/backlog/saved-filter", {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ project, filter }),
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as { filter?: unknown };
    if (json.filter === null) return { ok: true, filter: null };
    return isSavedFilterDto(json.filter) ? { ok: true, filter: json.filter } : { ok: false };
  } catch {
    return { ok: false };
  }
}

const isNames = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Kiểm hình JSON của bộ lọc đã lưu (web không import server). */
export function isSavedFilterDto(v: unknown): v is SavedFilterDto {
  if (typeof v !== "object" || v === null) return false;
  const f = v as Record<string, unknown>;
  return (
    (f.state === "open" || f.state === "closed" || f.state === "all") &&
    isNames(f.statuses) &&
    isNames(f.labels) &&
    typeof f.unassigned === "boolean" &&
    typeof f.claimable === "boolean"
  );
}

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
