import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";
import type { InviteStatus } from "../invites/api.ts";

/** DTO khai báo lại từ `/api/admin/members*` (khớp server; web không import server). */
export type MemberStatus = "active" | "locked" | "password_change_required";

export interface MemberProjectDto {
  readonly id: string;
  readonly title: string | null;
  readonly ref: string;
  readonly tracked: boolean;
}

export type MemberAccessDto =
  | { readonly kind: "full" }
  | { readonly kind: "granted"; readonly tools: ReadonlyArray<{ readonly tool: string; readonly projects: readonly MemberProjectDto[] }> };

export interface MemberSourceDto {
  readonly inviteId: number;
  readonly createdAt: string;
  readonly createdBy: string | null;
  readonly status: InviteStatus;
}

export interface MemberDto {
  readonly id: number;
  readonly username: string;
  readonly role: "admin" | "member";
  readonly status: MemberStatus;
  readonly lockedAt: string | null;
  readonly mustChangePassword: boolean;
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
  readonly activeSessions: number;
  readonly isSelf: boolean;
  readonly source: MemberSourceDto | null;
  readonly access: MemberAccessDto;
}

export const membersQueryKey = ["admin", "members"] as const;

export const fetchMembers = (signal?: AbortSignal): Promise<FetchResult<readonly MemberDto[]>> =>
  getJson("/api/admin/members", signal, (j) => (j as { members: MemberDto[] }).members);

/** Lỗi của lời gọi ghi: `code` là mã `error` của server, `"network"` khi mạng/5xx/JSON hỏng. */
export class MemberCallError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`admin members ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

async function send<T>(method: "PUT" | "POST", url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new MemberCallError(0, "network");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return json as T;
  const code = typeof json === "object" && json !== null && typeof (json as { error?: unknown }).error === "string" && res.status < 500 ? (json as { error: string }).error : "network";
  throw new MemberCallError(res.status, code);
}

const base = (id: number): string => `/api/admin/members/${id}`;

export const putAccess = (id: number, body: unknown): Promise<{ member: MemberDto }> => send("PUT", `${base(id)}/access`, body);
export const postLock = (id: number): Promise<{ member: MemberDto }> => send("POST", `${base(id)}/lock`, {});
export const postUnlock = (id: number): Promise<{ member: MemberDto }> => send("POST", `${base(id)}/unlock`, {});
export const postResetPassword = (id: number): Promise<{ member: MemberDto; temporaryPassword: string }> => send("POST", `${base(id)}/reset-password`, {});
export const putUsername = (id: number, username: string): Promise<{ member: MemberDto }> => send("PUT", `${base(id)}/username`, { username });
export const putRole = (id: number, role: "admin" | "member"): Promise<{ member: MemberDto }> => send("PUT", `${base(id)}/role`, { role });
/** Kết quả từng người của `POST /api/admin/members/grants` (131, D-3). */
export type BulkGrantOutcome = "granted" | "unchanged" | "not_found" | "skipped_admin" | "skipped_locked";

export interface BulkGrantResultDto {
  readonly userId: number;
  readonly outcome: BulkGrantOutcome;
}

/** (131) Cấp thêm quyền cho nhiều member. */
export const postBulkGrant = (body: unknown): Promise<{ results: readonly BulkGrantResultDto[] }> => send("POST", "/api/admin/members/grants", body);
