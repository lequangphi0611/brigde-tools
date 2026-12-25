import type { StatusTone } from "../../../../shared/ui/StatusBadge.tsx";
import type { GatewayDto, GatewayStatus, SettingsDto, WorkspaceDto } from "./api.ts";
import { copy } from "./source-settings-copy.ts";

const STATUSES: readonly string[] = ["no_gateway", "not_confirmed", "changed", "confirmed"];

const objectOf = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null);

/** JSON thô → `SettingsDto`; sai dạng → `null` (coi như lỗi tải, không vẽ trạng thái đoán). */
export function parseSettings(json: unknown): SettingsDto | null {
  const o = objectOf(json);
  const g = objectOf(o?.gateway);
  if (o === null || g === null || (o.domain !== null && typeof o.domain !== "string") || !Array.isArray(o.workspaces)) return null;
  const workspaces: WorkspaceDto[] = [];
  for (const raw of o.workspaces) {
    const w = objectOf(raw);
    if (w === null || typeof w.id !== "number" || typeof w.name !== "string" || typeof w.host !== "string") return null;
    const { connections, memoRunning } = w;
    if (typeof connections !== "number" || !Number.isInteger(connections) || connections < 0 || typeof memoRunning !== "boolean") return null;
    workspaces.push({ id: w.id, name: w.name, host: w.host, connections, memoRunning });
  }
  if (typeof g.status !== "string" || !STATUSES.includes(g.status)) return null;
  const status = g.status as GatewayStatus;
  const cur = objectOf(g.current);
  const current =
    cur !== null && typeof cur.fingerprint === "string" && typeof cur.maskedBaseUrl === "string"
      ? { fingerprint: cur.fingerprint, maskedBaseUrl: cur.maskedBaseUrl }
      : null;
  const con = objectOf(g.confirmed);
  const confirmed =
    con !== null && typeof con.fingerprint === "string" && typeof con.confirmedAt === "string"
      ? { fingerprint: con.fingerprint, confirmedAt: con.confirmedAt }
      : null;
  if (status !== "no_gateway" && current === null) return null;
  if ((status === "confirmed" || status === "changed") && confirmed === null) return null;
  return { domain: o.domain, workspaces, gateway: { status, current, confirmed } };
}

// ---- Domain ----

export interface DomainBlockView {
  readonly state: "not_set" | "set";
  /** `new`: đặt lần đầu; `change`: đổi được; `null`: còn workspace nên không có form. */
  readonly form: "new" | "change" | null;
}

export function domainBlockView(view: SettingsDto): DomainBlockView {
  if (view.domain === null) return { state: "not_set", form: "new" };
  return { state: "set", form: view.workspaces.length === 0 ? "change" : null };
}

export interface DomainError {
  readonly code: "invalid_domain" | "workspaces_exist" | "failed";
  readonly message: string;
  /** Lỗi của chính ô nhập: `aria-invalid` + đưa focus về ô. */
  readonly field: boolean;
}

export function domainErrorView(code: string): DomainError {
  const known = code === "invalid_domain" || code === "workspaces_exist" ? code : "failed";
  return { code: known, message: copy.domain.errors[known], field: known === "invalid_domain" };
}

/** `workspaces_exist` hết đúng khi danh sách lại trống. */
export function visibleDomainError(error: DomainError | null, workspaceCount: number): DomainError | null {
  return error?.code === "workspaces_exist" && workspaceCount === 0 ? null : error;
}

// ---- Workspace ----

export type WorkspaceState = "needs_domain" | "empty" | "list";

export function workspaceStateOf(view: SettingsDto): WorkspaceState {
  if (view.workspaces.length > 0) return "list";
  return view.domain === null ? "needs_domain" : "empty";
}

export const workspaceStateLabel = (count: number): string => (count === 0 ? copy.workspace.stateNone : copy.workspace.stateCount(count));

const isEnterprise = (domain: string): boolean => domain.endsWith(".enterprise.slack.com");

/** Dòng workspace mang đúng địa chỉ tổ chức: thường không phải địa chỉ của một workspace nên token sẽ không khớp. */
export const isOrgHost = (host: string, domain: string | null): boolean => domain !== null && host === domain && isEnterprise(domain);

export const hostPlaceholder = (domain: string): string => (isEnterprise(domain) ? copy.workspace.hostPlaceholderEnterprise : domain);

export const hostHint = (domain: string): string =>
  isEnterprise(domain) ? copy.workspace.hostHintEnterprise(domain) : copy.workspace.hostHintPlain(domain);

export interface WorkspaceError {
  readonly code: string;
  readonly message: string;
  /** `name` / `host`: lỗi của ô đó; `form`: đặt trên nút, không bôi đỏ ô nào. */
  readonly field: "name" | "host" | "form";
}

export function workspaceErrorView(code: string, domain: string | null): WorkspaceError {
  const e = copy.workspace.errors;
  switch (code) {
    case "invalid_workspace_name":
    case "workspace_name_taken":
      return { code, message: e[code], field: "name" };
    case "invalid_workspace_host":
    case "workspace_exists":
      return { code, message: e[code], field: "host" };
    case "host_outside_domain": {
      const d = domain ?? "";
      return { code, message: isEnterprise(d) ? e.outsideEnterprise : e.outsidePlain(d), field: "host" };
    }
    case "workspace_limit":
    case "domain_not_set":
      return { code, message: e[code], field: "form" };
    default:
      return { code: "failed", message: e.failed, field: "form" };
  }
}

/** Lỗi của lần thêm gần nhất: mã và domain lúc đó (đọc từ cache sau khi tải lại). */
export interface WorkspaceFailure {
  readonly code: string;
  readonly domain: string | null;
}

/** `host_outside_domain`, `domain_not_set` chỉ đúng với domain lúc lỗi: domain đã khác thì ẩn. */
export function visibleWorkspaceError(failure: WorkspaceFailure | null, domain: string | null): WorkspaceError | null {
  if (failure === null) return null;
  const tiedToDomain = failure.code === "host_outside_domain" || failure.code === "domain_not_set";
  return tiedToDomain && failure.domain !== domain ? null : workspaceErrorView(failure.code, failure.domain);
}

// ---- Xoá workspace ----

export type RemoveOutcome = "removed" | "workspace_in_use" | "workspace_not_found" | "failed";

export function removeOutcomeOf(status: number, json: unknown): RemoveOutcome {
  if (status === 200) return "removed";
  const code = objectOf(json)?.error;
  if (status === 409 && code === "workspace_in_use") return "workspace_in_use";
  if (status === 404 && code === "workspace_not_found") return "workspace_not_found";
  return "failed";
}

/** Gỡ workspace này thì có gì mất (178): quyết định hộp đơn giản hay hộp hậu quả, và câu báo xong. */
export type RemovalImpact = { readonly kind: "none" } | { readonly kind: "loss"; readonly people: number; readonly memoRunning: boolean };

export function removalImpact({ connections, memoRunning }: WorkspaceDto): RemovalImpact {
  return connections > 0 || memoRunning ? { kind: "loss", people: connections, memoRunning } : { kind: "none" };
}

export type AfterRemove =
  | { readonly kind: "gone" }
  | { readonly kind: "ask_again"; readonly workspace: WorkspaceDto }
  | { readonly kind: "error"; readonly error: "workspace_in_use" | "failed" };

/** Bước kế khi lần xoá không thành. `fresh`: cấu hình tải lại sau lần gửi, `undefined` khi không tải lại được. */
export function afterRemove(outcome: Exclude<RemoveOutcome, "removed">, fresh: SettingsDto | undefined, id: number): AfterRemove {
  if (outcome === "workspace_not_found") return { kind: "gone" };
  const workspace = fresh?.workspaces.find((ws) => ws.id === id);
  if (fresh !== undefined && workspace === undefined) return { kind: "gone" };
  if (outcome === "workspace_in_use" && workspace !== undefined && removalImpact(workspace).kind === "loss") return { kind: "ask_again", workspace };
  return { kind: "error", error: outcome };
}

export function removedNote(name: string, impact: RemovalImpact): string {
  const w = copy.workspace;
  if (impact.kind === "none") return w.removed(name);
  const base = impact.people > 0 ? w.removedWithTokens(name) : w.removed(name);
  return impact.memoRunning ? `${base} ${w.memoStopped}` : base;
}

// ---- Địa chỉ AI ----

export interface GatewayView {
  readonly label: string;
  readonly tone: StatusTone;
  /** Có nút xác nhận (kèm câu nhắc so và câu hậu quả). */
  readonly confirm: boolean;
  readonly compare: string | null;
  readonly confirmedFingerprint: boolean;
  readonly confirmedAt: boolean;
}

export function gatewayView(status: GatewayStatus): GatewayView {
  const g = copy.gateway;
  const label = g.states[status];
  switch (status) {
    case "no_gateway":
      return { label, tone: "neutral", confirm: false, compare: null, confirmedFingerprint: false, confirmedAt: false };
    case "not_confirmed":
      return { label, tone: "neutral", confirm: true, compare: g.compare.not_confirmed, confirmedFingerprint: false, confirmedAt: false };
    case "changed":
      return { label, tone: "warning", confirm: true, compare: g.compare.changed, confirmedFingerprint: true, confirmedAt: true };
    case "confirmed":
      return { label, tone: "ok", confirm: false, compare: null, confirmedFingerprint: false, confirmedAt: true };
  }
}

export const confirmButtonShown = (status: GatewayStatus): boolean => gatewayView(status).confirm;

/** Lỗi của lần xác nhận gần nhất: mã, dấu vân đã gửi và dấu vân trong cache sau khi tải lại. Câu chữ suy ra từ trạng thái hiện tại lúc vẽ. */
export interface GatewayFailure {
  readonly code: string;
  readonly sent: string;
  readonly fresh?: string | undefined;
}

export function gatewayErrorView(failure: GatewayFailure | null, gateway: GatewayDto): { readonly code: string; readonly message: string } | null {
  if (failure === null || gateway.status === "confirmed") return null;
  const e = copy.gateway.errors;
  const code = failure.code === "gateway_changed" && gateway.status === "no_gateway" ? "no_gateway" : failure.code;
  if (code === "gateway_changed") {
    // Prop có thể chậm cache một nhịp vẽ: còn dấu vân đã gửi thì lấy dấu vân đọc từ cache.
    const shown = gateway.current?.fingerprint;
    const fresh = shown !== undefined && shown !== failure.sent ? shown : failure.fresh;
    return { code, message: fresh !== undefined && fresh !== failure.sent ? e.changed(fresh) : e.changedStale };
  }
  if (code === "no_gateway") return { code, message: e.no_gateway };
  return { code: "failed", message: e.failed };
}
