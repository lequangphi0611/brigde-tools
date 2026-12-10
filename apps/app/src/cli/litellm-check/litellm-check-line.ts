import type { MessagesProbeResult, ModelsProbeResult, NetworkFailureKind } from "@app/ai-core/anthropic-api";
import { baseUrlHash, basePathOf } from "./litellm-check-input.ts";
import { structuredPasses, type Decision, type Skipped, type Step, type Verdict } from "./litellm-check-verdict.ts";

/** Định dạng dòng output (064, D-5): `litellm-check <bước> <mức> k=v …`. Giá trị chỉ là mã, enum, số, phiên bản, tên biến, băm. */

export type Level = "OK" | "FAIL" | "WARN" | "INFO" | "SKIP";
type Field = readonly [string, string | number | null | undefined];

export function line(step: string, level: Level | null, fields: readonly Field[] = []): string {
  const kv = fields.filter((f): f is readonly [string, string | number] => f[1] !== null && f[1] !== undefined).map(([k, v]) => `${k}=${v}`);
  return ["litellm-check", step, ...(level === null ? [] : [level]), ...kv].join(" ");
}

export const failLine = (code: string): string => `litellm-check FAIL ${code}`;

const TLS_VARS = ["NODE_EXTRA_CA_CERTS", "NODE_USE_SYSTEM_CA"] as const;
const PROXY_VARS = ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "NODE_USE_ENV_PROXY"] as const;

export interface EnvLineInput {
  nodeVersion: string;
  sdkVersion: string;
  platform: string;
  baseUrl: string;
  /** Model admin nhập; `undefined` = chế độ chỉ liệt kê. */
  model: string | undefined;
  env: Readonly<Record<string, string | undefined>>;
  execArgv: readonly string[];
}

function present(env: EnvLineInput["env"], names: readonly string[]): string {
  const keys = new Set(Object.keys(env).map((k) => k.toUpperCase()));
  const found = names.filter((n) => keys.has(n));
  return found.length > 0 ? found.join(",") : "none";
}

const claudePattern = /^(anthropic\/)?claude-[a-z0-9][a-z0-9.-]{0,62}(@[a-z0-9.-]{1,32})?$/;

export function envLine(i: EnvLineInput): string {
  const systemCa = i.execArgv.includes("--use-system-ca") || /(^|\s)--use-system-ca(\s|$)/.test(i.env["NODE_OPTIONS"] ?? "");
  const anthropic = Object.keys(i.env)
    .filter((k) => /^ANTHROPIC_[A-Z0-9_]{1,60}$/.test(k.toUpperCase()))
    .map((k) => k.toUpperCase())
    .sort();
  return line("env", "INFO", [
    ["node", /^v\d+\.\d+\.\d+$/.test(i.nodeVersion) ? i.nodeVersion : "other"],
    ["sdk", /^(\d+\.\d+\.\d+[A-Za-z0-9.+-]{0,24}|missing|unknown)$/.test(i.sdkVersion) ? i.sdkVersion : "unknown"],
    ["platform", /^[a-z0-9]{3,10}$/.test(i.platform) ? i.platform : "other"],
    ["base", "https"],
    ["hash", baseUrlHash(i.baseUrl)],
    ["basePath", basePathOf(i.baseUrl)],
    ["model", i.model === undefined ? "unset" : claudePattern.test(i.model) ? i.model : "custom"],
    ["tlsEnv", present(i.env, TLS_VARS)],
    ["proxyEnv", present(i.env, PROXY_VARS)],
    ["systemCa", systemCa ? "yes" : "no"],
    ["anthropicEnv", anthropic.length > 0 ? anthropic.join(",") : "none"],
  ]);
}

export type AuthKind = "bearer" | "x-api-key";

function failureFields(r: Exclude<ModelsProbeResult | MessagesProbeResult, { outcome: "ok" } | { outcome: "sdk_missing" }>): Field[] {
  return r.outcome === "http"
    ? [
        ["status", r.status],
        ["type", r.type],
        ["code", r.errorCode],
        ["ms", r.ms],
      ]
    : [
        ["network", r.kind],
        ["cause", r.cause],
        ["ms", r.ms],
      ];
}

export function modelsLine(auth: AuthKind, r: ModelsProbeResult): string {
  if (r.outcome === "sdk_missing") return failLine("sdk_not_installed");
  if (r.outcome !== "ok") return line("models", "FAIL", [["auth", auth], ...failureFields(r)]);
  return line("models", "OK", [
    ["auth", auth],
    ["status", r.status],
    ["total", r.total],
    ["claude", r.claudeCount],
    ["names", r.claudeIds.length > 0 ? r.claudeIds.join(",") : "none"],
    ["other", r.otherCount],
    ["litellm", r.litellmVersion],
    ["ms", r.ms],
  ]);
}

export function callLine(auth: AuthKind, r: Step<MessagesProbeResult>): string {
  if (r.outcome === "skip") return line("call", "SKIP", [["auth", auth], ["reason", r.reason]]);
  if (r.outcome === "sdk_missing") return failLine("sdk_not_installed");
  if (r.outcome !== "ok") return line("call", "FAIL", [["auth", auth], ...failureFields(r)]);
  return line("call", "OK", [
    ["auth", auth],
    ["status", r.status],
    ["model", r.model],
    ["stop", r.stopReason],
    ["in", r.inputTokens],
    ["out", r.outputTokens],
    ["blocks", r.textBlocks],
    ["ms", r.ms],
  ]);
}

export function structuredLine(mode: "output_config" | "prompt", auth: AuthKind | null, r: Step<MessagesProbeResult>): string {
  if (r.outcome === "skip") return line("structured", "SKIP", [["mode", mode], ["reason", r.reason]]);
  if (r.outcome === "sdk_missing") return failLine("sdk_not_installed");
  if (r.outcome !== "ok") return line("structured", "FAIL", [["mode", mode], ["auth", auth], ...failureFields(r)]);
  return line("structured", structuredPasses(r, mode) ? "OK" : "WARN", [
    ["mode", mode],
    ["auth", auth],
    ["status", r.status],
    ["json", r.json],
    ["schema", r.schema],
    ["stop", r.stopReason],
    ["in", r.inputTokens],
    ["out", r.outputTokens],
    ["ms", r.ms],
  ]);
}

export function cheapLine(kind: "fake_token" | "bad_url", r: Step<MessagesProbeResult>): string {
  if (r.outcome === "skip") return line("cheap", "SKIP", [["kind", kind], ["reason", r.reason]]);
  if (r.outcome === "sdk_missing") return failLine("sdk_not_installed");
  if (kind === "bad_url") {
    if (r.outcome === "network") return line("cheap", "OK", [["kind", kind], ["network", r.kind], ["cause", r.cause], ["ms", r.ms]]);
    return line("cheap", "WARN", [["kind", kind], ...(r.outcome === "http" ? ([["status", r.status]] as Field[]) : []), ["ms", r.ms]]);
  }
  if (r.outcome === "network") return line("cheap", "FAIL", [["kind", kind], ["network", r.kind], ["cause", r.cause], ["ms", r.ms]]);
  const status = r.status;
  const level: Level = status === 401 || status === 403 ? "OK" : status === 200 ? "WARN" : "INFO";
  return line("cheap", level, [["kind", kind], ["status", status], ["type", r.outcome === "http" ? r.type : null], ["ms", r.ms]]);
}

export function skipLine(step: string, reason: string, extra: readonly Field[] = []): string {
  return line(step, "SKIP", [...extra, ["reason", reason]]);
}

export function isSkipped(r: unknown): r is Skipped {
  return (r as { outcome?: unknown } | null)?.outcome === "skip";
}

export function hintLine(kind: NetworkFailureKind | "base_url_v1_suffix", text: string): string {
  return `litellm-check hint code=${kind} ${text}`;
}

export function resultLine(v: Verdict): string {
  return line("RESULT", null, [
    ["g18", v.g18],
    ["network", v.network],
    ["g2", v.g2],
    ["auth", v.auth],
    ["modelsAuth", v.modelsAuth],
    ["messages", v.messages],
    ["g4", v.g4],
    ["g17", v.g17],
    ["structured", v.structured],
    ["authEnforced", v.authEnforced],
    ["decision", v.decision satisfies Decision],
  ]);
}
