import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Options as SdkOptions } from "@anthropic-ai/claude-agent-sdk";
import {
  SDK_PROBE_PROMPT, buildProbeOptions, isPublicClaudeIdOrAlias, redactSecrets, safeId,
  type AgentSdkOptions, type ProbeCallInput,
} from "./probe-options.ts";

/** Kiểm lúc compile: bộ tuỳ chọn của ta luôn gán được cho `Options` của SDK. */
type _OptionsCompatible = AgentSdkOptions extends SdkOptions ? true : never;
const _compatible: _OptionsCompatible = true;
void _compatible;

/** Kiểu hẹp của message SDK, chỉ phần phép thử dùng. */
export type AgentSdkMessage = {
  type: string;
  subtype?: string;
  apiKeySource?: unknown;
  claude_code_version?: unknown;
  model?: unknown;
  tools?: unknown;
  mcp_servers?: unknown;
  error?: unknown;
  is_error?: unknown;
  usage?: { input_tokens?: unknown; output_tokens?: unknown } | null;
};
export type AgentSdkModelInfo = { value: string; resolvedModel?: string };
export type AgentSdkQuery = AsyncIterable<AgentSdkMessage> & {
  supportedModels(): Promise<AgentSdkModelInfo[]>;
  accountInfo?(): Promise<{ apiProvider?: unknown }>;
  close?(): void;
};
/** Seam tiêm vào để test; adapter thật bọc `query()` của SDK. */
export type AgentSdkQueryFn = (params: { prompt: string; options: AgentSdkOptions }) => AgentSdkQuery;

export class AgentSdkProbeFailure extends Error {
  constructor(readonly code: "sdk_not_installed" | "sdk_error" | "timeout") {
    super(code);
    this.name = "AgentSdkProbeFailure";
  }
}

const SDK_MODULE = "@anthropic-ai/claude-agent-sdk";

/** Nạp SDK bằng import động; lỗi nạp (kể cả thiếu gói) → `sdk_not_installed`, không lộ lỗi gốc. */
export async function loadAgentSdkQuery(importer: () => Promise<unknown> = () => import("@anthropic-ai/claude-agent-sdk")): Promise<AgentSdkQueryFn> {
  let mod: unknown;
  try {
    mod = await importer();
  } catch {
    throw new AgentSdkProbeFailure("sdk_not_installed");
  }
  const q = (mod as { query?: unknown } | null)?.query;
  if (typeof q !== "function") throw new AgentSdkProbeFailure("sdk_not_installed");
  return (params) => (q as (p: { prompt: string; options: SdkOptions }) => unknown)({ prompt: params.prompt, options: params.options }) as AgentSdkQuery;
}

export type AgentSdkProbeDeps = {
  query?: AgentSdkQueryFn;
  makeTempDir?: () => Promise<string>;
  removeDir?: (dir: string) => Promise<void>;
  now?: () => number;
};

export type AgentSdkProbeResult = {
  outcome: "ok" | "rejected";
  code: string | null;
  ms: number;
  claudeCodeVersion: string | null;
  apiKeySource: string | null;
  apiProvider: string | null;
  model: string | null;
  toolsCount: number;
  mcpCount: number;
  inputTokens: number;
  outputTokens: number;
};

const ERROR_ENUM: ReadonlySet<string> = new Set([
  "authentication_failed", "oauth_org_not_allowed", "account_on_hold", "verification_required", "billing_error", "rate_limit",
  "overloaded", "invalid_request", "model_not_found", "server_error", "unknown", "max_output_tokens", "cloud_credential_error",
]);
const RESULT_ERROR_ENUM: ReadonlySet<string> = new Set([
  "error_during_execution", "error_max_turns", "error_max_budget_usd", "error_max_structured_output_retries",
]);
const API_KEY_SOURCES: ReadonlySet<string> = new Set([
  "ANTHROPIC_API_KEY", "apiKeyHelper", "/login managed key", "none", "user", "project", "org", "temporary", "oauth",
]);
const API_PROVIDERS: ReadonlySet<string> = new Set([
  "firstParty", "bedrock", "vertex", "foundry", "anthropicAws", "anthropicGoogleCloud", "mantle", "gateway",
]);

const enumOrOther = (v: unknown, set: ReadonlySet<string>): string | null => (v === undefined || v === null ? null : typeof v === "string" && set.has(v) ? v : "other");
const count = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

const defaultMakeTempDir = () => mkdtemp(path.join(tmpdir(), "ghit-sdk-"));
const defaultRemoveDir = async (dir: string) => {
  try {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* best-effort (EPERM trên Windows) */
  }
};

/** Chạy `fn` trong một thư mục tạm rỗng mới; luôn xoá sau đó. */
async function withTempCwd<T>(deps: AgentSdkProbeDeps, fn: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = await (deps.makeTempDir ?? defaultMakeTempDir)();
  try {
    return await fn(cwd);
  } finally {
    await (deps.removeDir ?? defaultRemoveDir)(cwd).catch(() => {});
  }
}

function secretsOf(input: ProbeCallInput): string[] {
  return [input.token];
}

/**
 * Một lần gọi thật qua Agent SDK với bộ tuỳ chọn cố định. KHÔNG bao giờ trả hay ghi văn bản trả lời, văn bản lỗi,
 * `String(error)`, email, organization: chỉ mã, enum, số và định danh đã lọc.
 */
export async function probeAgentSdkCall(input: ProbeCallInput, deps: AgentSdkProbeDeps = {}): Promise<AgentSdkProbeResult> {
  const query = deps.query ?? (await loadAgentSdkQuery());
  const now = deps.now ?? Date.now;
  return withTempCwd(deps, async (cwd) => {
    const started = now();
    const ac = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, input.timeoutMs);
    const abortPromise = new Promise<"aborted">((resolve) => ac.signal.addEventListener("abort", () => resolve("aborted"), { once: true }));
    const secrets = secretsOf(input);
    const stderr = (data: string) => input.onStderr?.(redactSecrets(String(data), secrets));

    let assistantError: string | null = null;
    let resultErrorSubtype: string | null = null;
    let resultIsError = false;
    let sawResult = false;
    let resultOk = false;
    let threw = false;
    let init: AgentSdkMessage | null = null;
    let usage: AgentSdkMessage["usage"] = null;
    let apiProvider: Promise<string | null> | null = null;
    let q: AgentSdkQuery | null = null;
    try {
      q = query({ prompt: SDK_PROBE_PROMPT, options: buildProbeOptions(input, { cwd, abortController: ac, stderr }) });
      const it = q[Symbol.asyncIterator]();
      for (;;) {
        const step = await Promise.race([it.next(), abortPromise]);
        if (step === "aborted" || step.done) break;
        const m = step.value;
        if (m.type === "system" && m.subtype === "init") {
          init = m;
          const info = q.accountInfo?.bind(q);
          if (info) apiProvider = info().then((a) => enumOrOther(a?.apiProvider, API_PROVIDERS), () => null);
        } else if (m.type === "assistant" && m.error !== undefined && m.error !== null) {
          assistantError ??= typeof m.error === "string" && ERROR_ENUM.has(m.error) ? m.error : "unknown";
        } else if (m.type === "result") {
          sawResult = true;
          usage = m.usage ?? null;
          resultIsError = m.is_error === true;
          if (m.subtype === "success") resultOk = !resultIsError;
          else resultErrorSubtype = typeof m.subtype === "string" && RESULT_ERROR_ENUM.has(m.subtype) ? m.subtype : "api_error";
        }
      }
    } catch {
      threw = true;
    } finally {
      clearTimeout(timer);
      try {
        q?.close?.();
      } catch {
        /* đã đóng */
      }
    }
    const ms = Math.max(0, now() - started);
    const provider = apiProvider ? await Promise.race([apiProvider, new Promise<null>((r) => setTimeout(() => r(null), 200))]) : null;
    const code = resultOk
      ? null
      : (assistantError ?? resultErrorSubtype ?? (sawResult && resultIsError ? "api_error" : null) ?? (timedOut ? "timeout" : null) ?? (threw ? "sdk_error" : null) ?? "no_result");
    return {
      outcome: resultOk ? "ok" : "rejected",
      code,
      ms,
      claudeCodeVersion: init ? safeId(init.claude_code_version) : null,
      apiKeySource: init ? enumOrOther(init.apiKeySource, API_KEY_SOURCES) : null,
      apiProvider: provider,
      model: init ? safeId(init.model) : null,
      toolsCount: init ? count(init.tools) : 0,
      mcpCount: init ? count(init.mcp_servers) : 0,
      inputTokens: num(usage?.input_tokens),
      outputTokens: num(usage?.output_tokens),
    };
  });
}

/** Danh sách model của Claude Code (không phải của gateway): chỉ tên khớp id Claude công khai hay alias; còn lại chỉ đếm. */
export async function probeAgentSdkModels(input: ProbeCallInput, deps: AgentSdkProbeDeps = {}): Promise<{ total: number; names: string[] }> {
  const query = deps.query ?? (await loadAgentSdkQuery());
  return withTempCwd(deps, async (cwd) => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), input.timeoutMs);
    const abortPromise = new Promise<"aborted">((resolve) => ac.signal.addEventListener("abort", () => resolve("aborted"), { once: true }));
    let q: AgentSdkQuery | null = null;
    try {
      q = query({
        prompt: SDK_PROBE_PROMPT,
        options: buildProbeOptions({ ...input, settingSources: "none" }, { cwd, abortController: ac, stderr: (d) => input.onStderr?.(redactSecrets(String(d), secretsOf(input))) }),
      });
      const r = await Promise.race([q.supportedModels(), abortPromise]);
      if (r === "aborted") throw new AgentSdkProbeFailure("timeout");
      if (!Array.isArray(r)) throw new AgentSdkProbeFailure("sdk_error");
      const names = new Set<string>();
      for (const m of r) {
        for (const n of [m?.value, m?.resolvedModel]) if (typeof n === "string" && isPublicClaudeIdOrAlias(n)) names.add(n);
      }
      return { total: r.length, names: [...names].sort() };
    } catch (e) {
      throw e instanceof AgentSdkProbeFailure ? e : new AgentSdkProbeFailure("sdk_error");
    } finally {
      clearTimeout(timer);
      try {
        q?.close?.();
      } catch {
        /* đã đóng */
      }
    }
  });
}
