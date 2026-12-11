import type { MessagesProbeResult, ModelsProbeResult } from "@app/ai-core/anthropic-api";

/** Phán quyết G18/G2'/messages/G4/G17 (064, D-6), hàm thuần. Chỉ là gợi ý; quyết định cuối ghi trong file spike. */

export type Skipped = { outcome: "skip"; reason: string };
export type Step<T> = T | Skipped;

export interface VerdictInput {
  models: { bearer: ModelsProbeResult; xApiKey: ModelsProbeResult };
  call: { bearer: Step<MessagesProbeResult>; xApiKey: Step<MessagesProbeResult> };
  structured: { outputConfig: Step<MessagesProbeResult>; prompt: Step<MessagesProbeResult> };
  fakeToken: Step<MessagesProbeResult>;
}

export type Grade = "pass" | "fail" | "unknown";
export type Decision = "continue" | "stop" | "fix_network" | "ask_litellm_ops" | "incomplete";
export type AuthKinds = "bearer" | "x-api-key" | "bearer,x-api-key" | "none";

export interface Verdict {
  g18: "pass" | "fail";
  /** `kind` mạng đầu tiên khi g18 fail. */
  network: string | null;
  g2: Grade;
  auth: AuthKinds;
  modelsAuth: AuthKinds;
  messages: Grade;
  g4: Grade;
  g17: "pass" | "fallback" | "fail" | "skipped";
  structured: "output_config" | "prompt" | "none";
  authEnforced: "yes" | "no" | "unknown";
  decision: Decision;
}

type Result = ModelsProbeResult | MessagesProbeResult | Skipped;

function statusOf(r: Result): number | null {
  return r.outcome === "ok" || r.outcome === "http" ? r.status : null;
}
const isOk200 = (r: Result) => r.outcome === "ok" && r.status === 200;
const isAuthReject = (r: Result) => {
  const s = statusOf(r);
  return s === 401 || s === 403;
};

function authKinds(bearer: boolean, xApi: boolean): AuthKinds {
  return bearer && xApi ? "bearer,x-api-key" : bearer ? "bearer" : xApi ? "x-api-key" : "none";
}

function structuredPasses(r: Step<MessagesProbeResult>, mode: "output_config" | "prompt"): boolean {
  if (r.outcome !== "ok" || r.schema !== "ok") return false;
  return mode === "output_config" ? r.json === "strict" : r.json === "strict" || r.json === "fenced";
}
export { structuredPasses };

export function decideLiteLlmCheck(input: VerdictInput): Verdict {
  const { models, call, structured, fakeToken } = input;
  const toAdmin: Result[] = [models.bearer, models.xApiKey, call.bearer, call.xApiKey, structured.outputConfig, structured.prompt, fakeToken];
  const executed = toAdmin.filter((r) => r.outcome !== "skip");
  const g18 = executed.some((r) => statusOf(r) !== null) ? "pass" : "fail";
  const firstNet = executed.find((r) => r.outcome === "network");
  const network = g18 === "fail" && firstNet?.outcome === "network" ? firstNet.kind : null;

  const bearerOk = isOk200(call.bearer);
  const xOk = isOk200(call.xApiKey);
  // 082: chỉ 401 là key bị từ chối; LiteLLM trả 403 khi model không được phép với key (key vẫn hợp lệ).
  const is401 = (r: Result) => statusOf(r) === 401;
  const callRejected = is401(call.bearer) && is401(call.xApiKey);
  const g2: Grade = bearerOk || xOk ? "pass" : callRejected && isAuthReject(fakeToken) ? "fail" : "unknown";

  const is404or405 = (r: Result) => r.outcome === "http" && (r.status === 404 || r.status === 405) && r.type === null;
  const messages: Grade = bearerOk || xOk ? "pass" : g18 === "pass" && is404or405(call.bearer) && is404or405(call.xApiKey) ? "fail" : "unknown";

  const modelsOk = [models.bearer, models.xApiKey].filter((m): m is Extract<ModelsProbeResult, { outcome: "ok" }> => m.outcome === "ok");
  // 082: G4 = "gateway có model dùng được", không dựa vào tên `claude-*` (model theo key có thể là alias hoặc không phải Claude).
  const anyCallOk = bearerOk || xOk;
  const g4: Grade = anyCallOk || modelsOk.some((m) => m.total >= 1) ? "pass" : modelsOk.length > 0 && modelsOk.every((m) => m.total === 0) ? "fail" : "unknown";

  let g17: Verdict["g17"];
  let structuredBy: Verdict["structured"] = "none";
  if (structured.outputConfig.outcome === "skip" && structured.prompt.outcome === "skip") g17 = "skipped";
  else if (structuredPasses(structured.outputConfig, "output_config")) {
    g17 = "pass";
    structuredBy = "output_config";
  } else if (structuredPasses(structured.prompt, "prompt")) {
    g17 = "fallback";
    structuredBy = "prompt";
  } else g17 = "fail";

  const authEnforced: Verdict["authEnforced"] = isAuthReject(fakeToken) ? "yes" : isOk200(fakeToken) ? "no" : "unknown";

  let decision: Decision;
  if (g4 === "fail" || messages === "fail") decision = "stop";
  else if (g18 === "fail") decision = "fix_network";
  else if (g2 === "fail") decision = "ask_litellm_ops";
  else if (g2 === "unknown" || messages === "unknown" || g4 === "unknown" || g17 === "skipped") decision = "incomplete";
  else decision = "continue";

  return {
    g18,
    network,
    g2,
    auth: authKinds(bearerOk, xOk),
    modelsAuth: authKinds(isOk200(models.bearer), isOk200(models.xApiKey)),
    messages,
    g4,
    g17,
    structured: structuredBy,
    authEnforced,
    decision,
  };
}

export function exitCodeFor(decision: Decision): number {
  return decision === "continue" ? 0 : 1;
}
