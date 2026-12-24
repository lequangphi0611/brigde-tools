import type { StatusTone } from "../../../../shared/ui/StatusBadge.tsx";
import { copy } from "./slack-connections-copy.ts";

/** Logic thuần của trang Kết nối Slack (174f): đọc JSON, mã → câu, trạng thái → phần hiện. */

export type ReentryReason = "slack_rejected" | "scope_changed" | "workspace_changed" | "secret_unreadable";
export type ConnectionState = "not_connected" | "connected" | "needs_reentry";

/** `ConnectionView` của `/api/slack-catchup/connections` (174; khai báo lại, web không import server). */
export type ConnectionDto = { readonly workspaceId: number; readonly name: string; readonly host: string } & (
  | { readonly state: "not_connected" }
  | { readonly state: "connected"; readonly tokenHint: string; readonly savedAt: string; readonly checkedAt: string }
  | {
      readonly state: "needs_reentry";
      readonly reason: ReentryReason;
      readonly tokenHint: string;
      readonly savedAt: string;
      readonly checkedAt: string;
    }
);

export interface ConnectionsDto {
  /** Mọi workspace trong danh sách, theo thứ tự thêm. */
  readonly connections: readonly ConnectionDto[];
}

export type CheckFailureDto =
  | { readonly reason: "scope_extra" | "scope_missing"; readonly scopes: readonly string[] }
  | { readonly reason: "workspace_mismatch"; readonly matchesWorkspaceId: number | null }
  | { readonly reason: "slack_rate_limited"; readonly retryAfterSec: number | null }
  | { readonly reason: "token_rejected" | "scope_unreadable" | "org_wide_token" | "enterprise_missing" | "enterprise_mismatch" | "slack_unreachable" | "slack_error" };

export type CheckResultDto = { readonly ok: true } | { readonly ok: false; readonly failure: CheckFailureDto };

// ---- Đọc JSON ----

const REENTRY_REASONS: readonly string[] = ["slack_rejected", "scope_changed", "workspace_changed", "secret_unreadable"];
const PLAIN_REASONS: readonly string[] = ["token_rejected", "scope_unreadable", "org_wide_token", "enterprise_missing", "enterprise_mismatch", "slack_unreachable", "slack_error"];

const objectOf = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null);
const numberOrNull = (v: unknown): number | null => (typeof v === "number" ? v : null);

function parseConnection(raw: unknown): ConnectionDto | null {
  const o = objectOf(raw);
  if (o === null || typeof o.workspaceId !== "number" || typeof o.name !== "string" || typeof o.host !== "string") return null;
  const base = { workspaceId: o.workspaceId, name: o.name, host: o.host };
  if (o.state === "not_connected") return { ...base, state: "not_connected" };
  if (typeof o.tokenHint !== "string" || typeof o.savedAt !== "string" || typeof o.checkedAt !== "string") return null;
  const token = { tokenHint: o.tokenHint, savedAt: o.savedAt, checkedAt: o.checkedAt };
  if (o.state === "connected") return { ...base, ...token, state: "connected" };
  if (o.state !== "needs_reentry" || typeof o.reason !== "string" || !REENTRY_REASONS.includes(o.reason)) return null;
  return { ...base, ...token, state: "needs_reentry", reason: o.reason as ReentryReason };
}

/** Sai dạng → `null` (coi như lỗi tải, không vẽ trạng thái đoán). */
export function parseView(json: unknown): ConnectionsDto | null {
  const list = objectOf(json)?.connections;
  if (!Array.isArray(list)) return null;
  const connections: ConnectionDto[] = [];
  for (const raw of list) {
    const c = parseConnection(raw);
    if (c === null) return null;
    connections.push(c);
  }
  return { connections };
}

export function parseCheck(raw: unknown): CheckFailureDto | null {
  const o = objectOf(raw);
  if (o === null || typeof o.reason !== "string") return null;
  if (o.reason === "scope_extra" || o.reason === "scope_missing") {
    return Array.isArray(o.scopes) ? { reason: o.reason, scopes: o.scopes.filter((s): s is string => typeof s === "string") } : null;
  }
  if (o.reason === "workspace_mismatch") return { reason: o.reason, matchesWorkspaceId: numberOrNull(o.matchesWorkspaceId) };
  if (o.reason === "slack_rate_limited") return { reason: o.reason, retryAfterSec: numberOrNull(o.retryAfterSec) };
  return PLAIN_REASONS.includes(o.reason) ? ({ reason: o.reason } as CheckFailureDto) : null;
}

const WRITE_ERRORS = ["token_not_user", "token_invalid", "slack_check_failed", "secret_store_unavailable", "workspace_not_found", "not_connected", "secret_unreadable"] as const;
export type WriteError = (typeof WRITE_ERRORS)[number] | "failed";

/** Mạng (`null`), mã lạ, thân hỏng và 5xx (trừ `secret_store_unavailable`) đều là `failed`. */
export function writeErrorOf(reply: { readonly status: number; readonly json: unknown } | null): WriteError {
  if (reply === null) return "failed";
  const code = objectOf(reply.json)?.error;
  const known = WRITE_ERRORS.find((c) => c === code);
  if (known === undefined || (reply.status >= 500 && known !== "secret_store_unavailable")) return "failed";
  return known;
}

// ---- Trạng thái → phần hiện ----

export type FormMode = "new" | "replace" | "reentry";

export interface CardLayout {
  readonly facts: boolean;
  /** `null`: không có hàng nút. */
  readonly actions: { readonly check: boolean; readonly replace: boolean } | null;
  readonly form: FormMode | null;
}

export function cardLayout(connection: ConnectionDto, replacing: boolean): CardLayout {
  if (connection.state === "not_connected") return { facts: false, actions: null, form: "new" };
  if (connection.state === "needs_reentry") {
    return { facts: true, actions: { check: connection.reason !== "secret_unreadable", replace: false }, form: "reentry" };
  }
  return replacing ? { facts: true, actions: null, form: "replace" } : { facts: true, actions: { check: true, replace: true }, form: null };
}

export const badgeTone = (state: ConnectionState): StatusTone => (state === "connected" ? "ok" : state === "needs_reentry" ? "warning" : "neutral");

/** Hướng dẫn tạo app mở sẵn khi chưa có token nào; `null` khi danh sách trống (chưa chốt). */
export function guideOpenOf(connections: readonly ConnectionDto[]): boolean | null {
  return connections.length === 0 ? null : connections.every((c) => c.state === "not_connected");
}

export const emptyViewOf = (isAdmin: boolean): { readonly settingsLink: boolean } => ({ settingsLink: isAdmin });

/**
 * Thao tác xong chỉ lấy focus khi người dùng chưa chuyển đi nơi khác: focus đang mất (`null`, `body`) hoặc còn trong thẻ (gồm hộp thoại
 * của thẻ). Đang ở thẻ khác mà giật focus thì chữ gõ hay dán tiếp sẽ vào nhầm ô.
 */
export function mayTakeFocus<T>(active: T | null, body: T, card: { contains(node: T): boolean } | null): boolean {
  return active === null || active === body || card?.contains(active) === true;
}

export type GoneWorkspace = Pick<ConnectionDto, "workspaceId" | "name" | "host">;

/** Tên trong câu "không còn trong danh sách"; `null` khi workspace đã có lại (thêm lại thì id mới nên so cả địa chỉ). */
export function goneNameOf(gone: GoneWorkspace | null, connections: readonly ConnectionDto[]): string | null {
  if (gone === null) return null;
  return connections.some((c) => c.workspaceId === gone.workspaceId || c.host === gone.host) ? null : gone.name;
}

// ---- Mã → câu ----

const scopeList = (scopes: readonly string[]): string => [...new Set(scopes.map((s) => (s === "other" ? copy.unknownScope : s)))].join(", ");

const nameOf = (connections: readonly ConnectionDto[], id: number | null): string | null =>
  id === null ? null : (connections.find((c) => c.workspaceId === id)?.name ?? null);

/** Lỗi của lần lưu gần nhất; `stateAtSave` quyết câu đóng. Câu dựng lúc vẽ nên tên workspace theo danh sách hiện tại. */
export interface SaveFailure {
  readonly code: WriteError;
  readonly check?: CheckFailureDto | undefined;
  readonly stateAtSave: ConnectionState;
}

export interface SaveErrorView {
  readonly code: "token_not_user" | "token_invalid" | "slack_check_failed" | "secret_store_unavailable" | "failed";
  readonly reason?: CheckFailureDto["reason"];
  readonly message: string;
  /** Lỗi ở chính token: viền đỏ và `aria-invalid`. */
  readonly invalid: boolean;
}

const INVALID_REASONS: readonly string[] = ["token_rejected", "scope_extra", "scope_missing", "org_wide_token", "workspace_mismatch"];

function saveCheckMessage(check: CheckFailureDto, at: ConnectionDto, connections: readonly ConnectionDto[]): string {
  const m = copy.saveCheck;
  switch (check.reason) {
    case "scope_extra":
    case "scope_missing":
      return m[check.reason](scopeList(check.scopes));
    case "workspace_mismatch": {
      const other = nameOf(connections, check.matchesWorkspaceId);
      return other === null ? m.workspace_mismatch_unknown(at.name, at.host) : m.workspace_mismatch(at.name, other);
    }
    case "slack_rate_limited":
      return m.slack_rate_limited(check.retryAfterSec);
    case "org_wide_token":
    case "enterprise_missing":
      return m[check.reason](at.name);
    default:
      return m[check.reason];
  }
}

export function saveErrorView(failure: SaveFailure, at: ConnectionDto, connections: readonly ConnectionDto[]): SaveErrorView {
  const closing = copy.closing[failure.stateAtSave];
  if (failure.code === "slack_check_failed" && failure.check !== undefined) {
    const { reason } = failure.check;
    return { code: failure.code, reason, message: `${saveCheckMessage(failure.check, at, connections)} ${closing}`, invalid: INVALID_REASONS.includes(reason) };
  }
  const code = failure.code;
  if (code === "token_not_user" || code === "token_invalid") return { code, message: `${copy.saveErrors[code]} ${closing}`, invalid: true };
  if (code === "secret_store_unavailable") return { code, message: `${copy.saveErrors[code]} ${closing}`, invalid: false };
  return { code: "failed", message: copy.saveErrors.failed, invalid: false };
}

/** Kết quả của lần bấm Kiểm tra lại gần nhất. */
export type CheckLine = { readonly kind: "checked"; readonly check: CheckResultDto } | { readonly kind: "failed" } | { readonly kind: "gone" };

export interface CheckLineView {
  readonly result: "ok" | "kept" | "rejected" | "failed" | "gone";
  readonly reason?: CheckFailureDto["reason"];
  readonly message: string;
}

/** `null`: kết quả không còn đúng với trạng thái đang hiện (đổi ở nơi khác) nên không vẽ. */
export function checkLineView(line: CheckLine, at: ConnectionDto, connections: readonly ConnectionDto[]): CheckLineView | null {
  if (line.kind === "failed") return { result: "failed", message: copy.checkFailed };
  if (line.kind === "gone") return at.state === "connected" ? null : { result: "gone", message: copy.checkGone };
  if (line.check.ok) return at.state === "connected" ? { result: "ok", message: copy.checkOk } : null;
  const failure = line.check.failure;
  const { reason } = failure;
  if (reason === "slack_unreachable" || reason === "slack_rate_limited" || reason === "slack_error" || reason === "scope_unreadable") {
    if (at.state === "not_connected") return null;
    const sentence = failure.reason === "slack_rate_limited" ? copy.checkKept.slack_rate_limited(failure.retryAfterSec) : copy.checkKept[reason as "slack_error"];
    return { result: "kept", reason, message: `${sentence} ${copy.keptClosing[at.state]}` };
  }
  if (at.state !== "needs_reentry") return null;
  const m = copy.checkRejected;
  let message: string;
  switch (failure.reason) {
    case "scope_extra":
    case "scope_missing":
      message = m[failure.reason](scopeList(failure.scopes));
      break;
    case "workspace_mismatch": {
      const other = nameOf(connections, failure.matchesWorkspaceId);
      message = other === null ? m.workspace_mismatch_unknown : m.workspace_mismatch(other);
      break;
    }
    default:
      message = m[failure.reason as "token_rejected" | "org_wide_token" | "enterprise_missing" | "enterprise_mismatch"];
  }
  return { result: "rejected", reason, message };
}
