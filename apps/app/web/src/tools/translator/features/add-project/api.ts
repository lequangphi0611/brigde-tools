/** DTO khai báo lại từ `POST /api/projects/inspect` và `POST /api/projects` (013b; web không import server). */
export interface InspectFieldDto {
  readonly name: string;
  readonly options: readonly string[];
}

export interface InspectOkDto {
  readonly project: { readonly owner: string; readonly ownerType: "org" | "user"; readonly number: number; readonly title: string | null };
  readonly itemCount: number;
  readonly sample: {
    readonly items: number;
    readonly repos: readonly { readonly repo: string; readonly issues: number }[];
    readonly inaccessible: number;
  };
  readonly fields: readonly InspectFieldDto[];
  readonly suggestion: { readonly statusField: string | null; readonly closedStatuses: readonly string[] };
}

export type WizardErrorCode =
  | "invalid_url"
  | "wrong_host"
  | "not_project_url"
  | "closed_without_field"
  | "already_tracked"
  | "project_not_found"
  | "github_failed"
  | "owner_not_allowed"
  | "tracked_not_granted"
  | "self_grantable"
  | "not_tracked"
  | "unknown";

/**
 * Lỗi đã chuẩn hoá: `seq`/`source` chỉ có ở `already_tracked`, `reason` chỉ có ở `github_failed`, `title` chỉ có ở `self_grantable`
 * (119: board đang theo dõi, member tự cấp được; `null` khi server không có tên).
 */
export interface WizardError {
  readonly code: WizardErrorCode;
  readonly seq?: number;
  readonly source?: "config" | "app";
  readonly reason?: string;
  readonly title?: string | null;
}

export type InspectResult = { readonly kind: "ok"; readonly data: InspectOkDto } | { readonly kind: "error"; readonly error: WizardError };
export type AddResult = { readonly kind: "added"; readonly seq: number; readonly reactivated: boolean } | { readonly kind: "error"; readonly error: WizardError };

export interface AddProjectInput {
  readonly url: string;
  readonly statusField: string | null;
  readonly closedStatuses: readonly string[];
}

const KNOWN: ReadonlySet<string> = new Set<WizardErrorCode>([
  "invalid_url",
  "wrong_host",
  "not_project_url",
  "closed_without_field",
  "already_tracked",
  "project_not_found",
  "github_failed",
  "owner_not_allowed",
  "tracked_not_granted",
  "self_grantable",
  "not_tracked",
]);

/** Thân lỗi của server → `WizardError`; hình lạ → `unknown` (thuần, có test). */
export function parseWizardError(body: unknown): WizardError {
  if (typeof body !== "object" || body === null) return { code: "unknown" };
  const b = body as Record<string, unknown>;
  const code = typeof b["error"] === "string" && KNOWN.has(b["error"]) ? (b["error"] as WizardErrorCode) : "unknown";
  const seq = typeof b["seq"] === "number" ? b["seq"] : undefined;
  const source = b["source"] === "config" || b["source"] === "app" ? b["source"] : undefined;
  const reason = typeof b["reason"] === "string" ? b["reason"] : undefined;
  const title = code === "self_grantable" ? { title: typeof b["title"] === "string" ? b["title"] : null } : {};
  return { code, ...(seq !== undefined ? { seq } : {}), ...(source !== undefined ? { source } : {}), ...(reason !== undefined ? { reason } : {}), ...title };
}

/** (119 UI-3) Mã lỗi của `POST /api/projects/self-grant` mà wizard phân biệt; còn lại (mạng, 5xx, 400, hình lạ) là `unknown`. */
export type SelfGrantErrorCode = "tracked_not_granted" | "owner_not_allowed" | "not_tracked" | "already_tracked" | "unknown";

export type SelfGrantResult =
  | { readonly kind: "granted"; readonly seq: number }
  | { readonly kind: "error"; readonly code: SelfGrantErrorCode; readonly seq?: number };

/** Mã trạng thái + thân của `POST /api/projects/self-grant` → kết quả (thuần, có test). `status` null = lỗi mạng. */
export function parseSelfGrantResult(status: number | null, json: unknown): SelfGrantResult {
  const b = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  if (status === 200) return typeof b["seq"] === "number" ? { kind: "granted", seq: b["seq"] } : { kind: "error", code: "unknown" };
  if (status !== 409) return { kind: "error", code: "unknown" };
  switch (b["error"]) {
    case "tracked_not_granted":
    case "owner_not_allowed":
    case "not_tracked":
      return { kind: "error", code: b["error"] };
    case "already_tracked":
      return typeof b["seq"] === "number" ? { kind: "error", code: "already_tracked", seq: b["seq"] } : { kind: "error", code: "unknown" };
    default:
      return { kind: "error", code: "unknown" };
  }
}

/** (119 D-8) `POST /api/projects/self-grant { url }` (route `scoped`). Không ném. */
export async function postSelfGrant(url: string): Promise<SelfGrantResult> {
  try {
    const res = await fetch("/api/projects/self-grant", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ url }),
    });
    return parseSelfGrantResult(res.status, await res.json().catch(() => undefined));
  } catch {
    return parseSelfGrantResult(null, undefined);
  }
}

async function postJson(url: string, body: unknown): Promise<{ readonly ok: boolean; readonly json: unknown } | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, json: await res.json().catch(() => undefined) };
  } catch {
    return null;
  }
}

/** Không ném: mạng hỏng hay hình lạ đều thành `error` với mã `unknown`. */
export async function postInspect(url: string): Promise<InspectResult> {
  const res = await postJson("/api/projects/inspect", { url });
  if (res === null) return { kind: "error", error: { code: "unknown" } };
  if (!res.ok) return { kind: "error", error: parseWizardError(res.json) };
  return { kind: "ok", data: res.json as InspectOkDto };
}

export async function postAddProject(input: AddProjectInput): Promise<AddResult> {
  const res = await postJson("/api/projects", { url: input.url, statusField: input.statusField, closedStatuses: input.closedStatuses });
  if (res === null) return { kind: "error", error: { code: "unknown" } };
  if (!res.ok) return { kind: "error", error: parseWizardError(res.json) };
  const j = res.json as { seq?: unknown; reactivated?: unknown } | undefined;
  if (typeof j?.seq !== "number") return { kind: "error", error: { code: "unknown" } };
  return { kind: "added", seq: j.seq, reactivated: j.reactivated === true };
}
