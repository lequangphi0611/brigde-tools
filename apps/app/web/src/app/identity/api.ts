import type { QueryClient } from "@tanstack/react-query";
import { reconnectChangeFeed } from "../../shared/api/change-feed/index.ts";
import { notifySignIn, notifySignOut } from "../../shared/api/session-signals.ts";
import { forgetVisits } from "../../shared/router/nav-memory.ts";
import type { AiConnectionCheck, CheckBody, KeyBody } from "../ai-connection/ai-connection-types.ts";
import type { AccountAiKeyView, AiKeyInUse } from "./account-ai-key-logic.ts";
import type { GitHubLoginView } from "./account-github-logic.ts";

/** DTO khai báo lại từ `GET /api/session` (khớp server; web không import server). */
export type SessionDto =
  | { readonly state: "setup_required"; readonly setupAllowedHere: boolean }
  | { readonly state: "anonymous" }
  | { readonly state: "authenticated"; readonly user: UserDto; readonly access: AccessDto };

/** "Được gì" (030, D-4): tool được dùng; `projects` = `"all"` (admin) hoặc danh sách project được cấp, vắng khi tool không theo project. Tool hệ thống không liệt kê (suy từ `role`). */
export interface AccessDto {
  readonly tools: ReadonlyArray<{ readonly tool: string; readonly projects?: "all" | readonly string[] }>;
}

/** Thân `POST /api/session` (200) và `POST /api/setup` (201). */
export interface SignedInDto {
  readonly user: UserDto;
  readonly access: AccessDto;
}

export interface UserDto {
  readonly username: string;
  readonly role: "admin" | "member";
  /** Phải đổi mật khẩu trước khi dùng gì khác (060). */
  readonly mustChangePassword: boolean;
}

/** `GET /api/setup` (200). 409 `already_set_up` được trả riêng. */
export interface SetupInfoDto {
  readonly allowedHere: boolean;
  readonly suggestedUsername: string | null;
}

import { sessionQueryKey } from "../../shared/api/viewer-role.ts";
export { sessionQueryKey };
export const setupInfoQueryKey = ["app", "setup-info"] as const;

/** Kết quả lời gọi ghi/đọc: `code` là mã lỗi của server (`error`), `"network"` khi mạng/5xx/JSON hỏng. */
export type CallResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly code: string; readonly retryAfterSec: number | null };

async function call<T>(method: string, url: string, body: unknown, pick: (json: unknown) => T): Promise<CallResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      // Mọi lời gọi ghi (kể cả DELETE) bắt buộc JSON (415 nếu thiếu).
      headers: method === "GET" ? { accept: "application/json" } : { "content-type": "application/json", accept: "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json: unknown = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: pick(json) };
    const obj = (typeof json === "object" && json !== null ? json : {}) as { error?: unknown; retryAfterSec?: unknown };
    const known = res.status < 500 && typeof obj.error === "string";
    return {
      ok: false,
      status: res.status,
      code: known ? (obj.error as string) : "network",
      retryAfterSec: typeof obj.retryAfterSec === "number" ? obj.retryAfterSec : null,
    };
  } catch {
    return { ok: false, status: 0, code: "network", retryAfterSec: null };
  }
}

export const fetchSession = (): Promise<CallResult<SessionDto>> => call("GET", "/api/session", undefined, (j) => j as SessionDto);
export const fetchSetupInfo = (): Promise<CallResult<SetupInfoDto>> => call("GET", "/api/setup", undefined, (j) => j as SetupInfoDto);
export const postSetup = (username: string, password: string): Promise<CallResult<SignedInDto>> =>
  call("POST", "/api/setup", { username, password }, (j) => j as SignedInDto);
export const postLogin = (username: string, password: string): Promise<CallResult<SignedInDto>> =>
  call("POST", "/api/session", { username, password }, (j) => j as SignedInDto);
export const deleteSession = (): Promise<CallResult<null>> => call("DELETE", "/api/session", {}, () => null);
export const putPassword = async (currentPassword: string, newPassword: string): Promise<CallResult<null>> => {
  const result = await call<null>("PUT", "/api/account/password", { currentPassword, newPassword }, () => null);
  if (result.ok) reconnectChangeFeed(); // đổi mật khẩu thu hồi các phiên khác và buộc kiểm lại phiên này (052)
  return result;
};

/** `GET /api/invites/:token` (200, 059): quyền của link, chỉ project đang theo dõi; tool `scope: "none"` không có `projects`. */
export interface InvitePreviewDto {
  readonly tools: ReadonlyArray<{ readonly tool: string; readonly projects?: ReadonlyArray<{ readonly title: string | null; readonly ref: string }> }>;
}

export const inviteQueryKey = (token: string) => ["invite", token] as const;
export const fetchInvitePreview = (token: string): Promise<CallResult<InvitePreviewDto>> =>
  call("GET", `/api/invites/${encodeURIComponent(token)}`, undefined, (j) => j as InvitePreviewDto);
export const postInviteSignup = (token: string, username: string, password: string): Promise<CallResult<SignedInDto>> =>
  call("POST", `/api/invites/${encodeURIComponent(token)}/signup`, { username, password }, (j) => j as SignedInDto);

/** Đặt phiên vào cache sau khi đăng nhập/thiết lập thành công (guard dùng lại, không gọi lại server). */
export function setAuthenticated(client: QueryClient, signedIn: SignedInDto): void {
  notifySignIn(signedIn.user.username);
  const session: SessionDto = { state: "authenticated", user: signedIn.user, access: signedIn.access };
  client.setQueryData<SessionDto>(sessionQueryKey, session);
  reconnectChangeFeed();
}

/** Xoá phiên khỏi cache sau khi đăng xuất (về `anonymous`). */
export function setAnonymous(client: QueryClient): void {
  notifySignOut();
  forgetVisits();
  client.setQueryData<SessionDto>(sessionQueryKey, { state: "anonymous" });
  reconnectChangeFeed();
}

// ---- Key AI cá nhân (073 D-4): `/api/account/ai-key*`, tool `app`, mọi người dùng đã đăng nhập ----

export type { AccountAiKeyView, AiKeyInUse } from "./account-ai-key-logic.ts";

/** Query riêng của trang Key AI (không gộp với query phiên). */
export const accountAiKeyQueryKey = ["app", "account-ai-key"] as const;

const AI_KEY = "/api/account/ai-key";

/** Lỗi của lời gọi key AI: `code` là mã `error` của server; `"network"` khi mạng/5xx lạ/JSON hỏng (giữ `secret_store_unavailable` dù là 500). */
export class AccountAiKeyCallError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`account ai-key ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

async function sendAiKey<T>(method: "GET" | "PUT" | "POST" | "DELETE", url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: method === "GET" ? { accept: "application/json" } : { "content-type": "application/json", accept: "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal === undefined ? {} : { signal }),
    });
  } catch {
    throw new AccountAiKeyCallError(0, "network");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok && json !== null) return json as T;
  const obj = typeof json === "object" && json !== null ? (json as { error?: unknown }) : {};
  const error = typeof obj.error === "string" ? obj.error : undefined;
  const code = error !== undefined && (res.status < 500 || error === "secret_store_unavailable") ? error : "network";
  throw new AccountAiKeyCallError(res.status, code);
}

export const fetchAccountAiKey = (signal?: AbortSignal): Promise<AccountAiKeyView> => sendAiKey("GET", AI_KEY, undefined, signal);
export const putAccountAiKey = (body: KeyBody): Promise<AccountAiKeyView> => sendAiKey("PUT", AI_KEY, body);
/** Server đòi thân đúng `{}` (thân rỗng → 400). */
export const deleteAccountAiKey = (): Promise<AccountAiKeyView> => sendAiKey("DELETE", AI_KEY, {});
export const postAccountAiKeyCheck = (body: CheckBody): Promise<AiConnectionCheck> => sendAiKey("POST", `${AI_KEY}/check`, body);

/** Query riêng của phần tử "key đang dùng" (114 D-3): lỗi tải chỉ ở phần tử đó, khối Key AI vẫn dùng được. */
export const aiKeyInUseQueryKey = ["app", "account-ai-key-in-use"] as const;
/** `GET /api/account/ai-key/in-use` (114): key các tool AI đang dùng cho chính người gọi. */
export const fetchAiKeyInUse = (signal?: AbortSignal): Promise<AiKeyInUse> => sendAiKey("GET", `${AI_KEY}/in-use`, undefined, signal);

// ---- GitHub login (104, D-5): `/api/account/github-login`, tool `app`, của chính người gọi ----

export type { GitHubLoginView } from "./account-github-logic.ts";

/** Query riêng của mục GitHub login trên `/account`. */
export const githubLoginQueryKey = ["app", "github-login"] as const;

const GITHUB_LOGIN = "/api/account/github-login";

/** Đọc GitHub login (server có thể tra GitHub, tới 5 giây). */
export const fetchGitHubLogin = (): Promise<CallResult<GitHubLoginView>> => call("GET", GITHUB_LOGIN, undefined, (j) => j as GitHubLoginView);

/** Lưu GitHub login rồi server tra lại: `null` = dùng username; gửi lại thiết lập đang lưu = "Kiểm tra lại". */
export const putGitHubLogin = (login: string | null): Promise<CallResult<GitHubLoginView>> => call("PUT", GITHUB_LOGIN, { login }, (j) => j as GitHubLoginView);
