import { isPublicClaudeIdOrAlias } from "@app/ai-core/agent-sdk";
import type { GatewayModels } from "./gateway-models.ts";
import type { UrlRelation } from "./machine-settings.ts";

/** Phán quyết G2/G3/G4 theo D-6 (hàm thuần). Chỉ là gợi ý; quyết định cuối ghi trong file spike. */

export type CredentialVarName = "ANTHROPIC_AUTH_TOKEN" | "ANTHROPIC_API_KEY";
export interface Attempt {
  outcome: "ok" | "rejected";
  code: string | null;
}
export interface CallAttempt extends Attempt {
  model: string | null;
}

export interface VerdictInput {
  calls: Partial<Record<CredentialVarName, CallAttempt>>;
  canaryKeyNone: Attempt | null;
  canaryUrlNone: Attempt | null;
  /** Quan hệ base URL ghim trong managed settings với URL admin; `none` = không ghim hoặc không có file. */
  managedBaseUrl: UrlRelation;
  gateway: GatewayModels | null;
}

export type Grade = "pass" | "fail" | "unknown";
export type G3Grade = Grade | "pass_pinned";
export type Decision = "continue" | "stop" | "ask_litellm_ops" | "incomplete";

export interface Verdict {
  g2: Grade;
  g3: G3Grade;
  g4: Grade;
  vars: CredentialVarName[];
  decision: Decision;
}

/** Mã trả từ một server thật (request đã tới nơi và bị từ chối theo nội dung). */
const REAL_SERVER_CODES: ReadonlySet<string> = new Set([
  "authentication_failed", "oauth_org_not_allowed", "account_on_hold", "verification_required", "billing_error",
  "rate_limit", "overloaded", "invalid_request", "model_not_found",
]);
/** Mã coi là "không tới được server" (kết nối/hết giờ/không có kết quả). Cần kiểm chứng trên máy thật. */
const CONNECTION_CODES: ReadonlySet<string> = new Set(["timeout", "no_result", "sdk_error", "unknown", "server_error", "api_error"]);

type UrlCanary = "overridden" | "respected" | "unclear";
function classifyUrlCanary(a: Attempt): UrlCanary {
  if (a.outcome === "ok") return "overridden";
  const c = a.code ?? "";
  if (REAL_SERVER_CODES.has(c)) return "overridden";
  return CONNECTION_CODES.has(c) ? "respected" : "unclear";
}

const ORDER: CredentialVarName[] = ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"];

export function decideSdkCheck(input: VerdictInput): Verdict {
  const attempts = ORDER.flatMap((v) => (input.calls[v] ? [{ v, a: input.calls[v] as CallAttempt }] : []));
  const vars = attempts.filter((x) => x.a.outcome === "ok").map((x) => x.v);
  const anyOk = vars.length > 0;
  const bothRejected = attempts.length === ORDER.length && !anyOk;
  const keyNone = input.canaryKeyNone;
  const keyNoneRejected = keyNone?.outcome === "rejected";

  const g2: Grade = anyOk ? "pass" : bothRejected && keyNoneRejected ? "fail" : "unknown";

  const url = input.canaryUrlNone ? classifyUrlCanary(input.canaryUrlNone) : null;
  const pinnedSame = input.managedBaseUrl === "same";
  let g3: G3Grade;
  if (keyNone?.outcome === "ok" || (url === "overridden" && !pinnedSame)) g3 = "fail";
  else if (g2 === "pass" && keyNoneRejected && url === "respected") g3 = "pass";
  else if (g2 === "pass" && keyNoneRejected && url === "overridden" && pinnedSame) g3 = "pass_pinned";
  else g3 = "unknown";

  const goodModelCall = attempts.some((x) => x.a.outcome === "ok" && x.a.model !== null && isPublicClaudeIdOrAlias(x.a.model));
  const g4: Grade = goodModelCall ? "pass" : input.gateway?.kind === "ok" && input.gateway.claudeNames.length === 0 && !anyOk ? "fail" : "unknown";

  const decision: Decision = g3 === "fail" || g4 === "fail" ? "stop" : g2 === "fail" ? "ask_litellm_ops" : g2 === "unknown" || g3 === "unknown" || g4 === "unknown" ? "incomplete" : "continue";
  return { g2, g3, g4, vars, decision };
}

export function exitCodeOf(v: Verdict): number {
  return v.decision === "continue" ? 0 : 1;
}
