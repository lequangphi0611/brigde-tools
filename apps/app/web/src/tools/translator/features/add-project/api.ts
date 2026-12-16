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
  | "unknown";

/** Lỗi đã chuẩn hoá: `seq`/`source` chỉ có ở `already_tracked`, `reason` chỉ có ở `github_failed`. */
export interface WizardError {
  readonly code: WizardErrorCode;
  readonly seq?: number;
  readonly source?: "config" | "app";
  readonly reason?: string;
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
]);

/** Thân lỗi của server → `WizardError`; hình lạ → `unknown` (thuần, có test). */
export function parseWizardError(body: unknown): WizardError {
  if (typeof body !== "object" || body === null) return { code: "unknown" };
  const b = body as Record<string, unknown>;
  const code = typeof b["error"] === "string" && KNOWN.has(b["error"]) ? (b["error"] as WizardErrorCode) : "unknown";
  const seq = typeof b["seq"] === "number" ? b["seq"] : undefined;
  const source = b["source"] === "config" || b["source"] === "app" ? b["source"] : undefined;
  const reason = typeof b["reason"] === "string" ? b["reason"] : undefined;
  return { code, ...(seq !== undefined ? { seq } : {}), ...(source !== undefined ? { source } : {}), ...(reason !== undefined ? { reason } : {}) };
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
