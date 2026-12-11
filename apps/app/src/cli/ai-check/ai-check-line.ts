/**
 * Dòng output của `pnpm -s ai-check` (072, D-6): `ai-check <OK|WARN|SKIP|FAIL> k=v …` và tối đa một dòng `ai-check hint …`.
 * Giá trị chỉ là mã, số, tên biến, băm 8 hex: không token, base URL, host, model, id model hay đường dẫn.
 */

export type AiCheckLevel = "OK" | "WARN" | "SKIP" | "FAIL";
export type AiProviderId = "claude-cli" | "anthropic-api";
export type DataSource = "arg" | "APP_DATA_DIR" | "LOCALAPPDATA" | "XDG_DATA_HOME" | "fallback";
export type StorageReason = "db_missing" | "db_corrupt" | "schema_outdated" | "schema_too_new" | "open_failed";

/** Kết quả gọi thử, đã ánh xạ từ `AiConnectionCheck` (chỉ mã). */
export type AiCheckApi =
  | { readonly api: "ok"; readonly listed: boolean; readonly models: number }
  | { readonly api: "not_configured"; readonly reason: "base_url_not_set" | "key_not_set" | "base_url_needs_reentry" | "key_needs_reentry" }
  | { readonly api: "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error"; readonly status: number }
  | { readonly api: "bad_response" }
  | { readonly api: "unreachable"; readonly network: string; readonly cause: string | null };

/** Biến môi trường nhìn thấy (chỉ tên) + `--use-system-ca`; cùng tập biến với dòng `env` của `litellm-check` (064). */
export interface EnvSeen {
  readonly tlsEnv: string;
  readonly proxyEnv: string;
  readonly systemCa: boolean;
}

export interface AiCheckLineInput {
  readonly provider: AiProviderId;
  readonly result: AiCheckApi;
  readonly ms: number;
  /** Dấu vân 8 hex của base URL đã lưu; null khi chưa đặt hoặc không giải mã được. */
  readonly hash: string | null;
  readonly env: EnvSeen;
  readonly data: DataSource;
}

const TLS_VARS = ["NODE_EXTRA_CA_CERTS", "NODE_USE_SYSTEM_CA"] as const;
const PROXY_VARS = ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "NODE_USE_ENV_PROXY"] as const;

function present(env: Readonly<Record<string, string | undefined>>, names: readonly string[]): string {
  const keys = new Set(Object.keys(env).filter((k) => env[k] !== undefined).map((k) => k.toUpperCase()));
  const found = names.filter((n) => keys.has(n));
  return found.length > 0 ? found.join(",") : "none";
}

/** Tên biến CA/proxy có mặt (không giá trị) và Node có bật `--use-system-ca` không (execArgv hoặc NODE_OPTIONS). */
export function envSeen(env: Readonly<Record<string, string | undefined>>, execArgv: readonly string[]): EnvSeen {
  const nodeOptions = Object.entries(env).find(([k]) => k.toUpperCase() === "NODE_OPTIONS")?.[1] ?? "";
  return {
    tlsEnv: present(env, TLS_VARS),
    proxyEnv: present(env, PROXY_VARS),
    systemCa: execArgv.includes("--use-system-ca") || /(^|\s)--use-system-ca(\s|$)/.test(nodeOptions),
  };
}

/** Mức của dòng: OK; WARN khi model của key không có trong danh sách; SKIP khi chưa cấu hình; còn lại FAIL. */
export function levelOf(result: AiCheckApi): AiCheckLevel {
  if (result.api === "ok") return result.listed ? "OK" : "WARN";
  if (result.api === "not_configured" && (result.reason === "base_url_not_set" || result.reason === "key_not_set")) return "SKIP";
  return "FAIL";
}

/** Mã `cause` an toàn: mã kiểu Node (chữ hoa, số, `_`), `other`; null → `none`; lạ → `other`. */
export const causeOf = (cause: string | null): string => (cause === null ? "none" : /^([A-Z][A-Z0-9_]{0,63}|other)$/.test(cause) ? cause : "other");

const HASH = /^[0-9a-f]{8}$/;

function apiFields(r: AiCheckApi): string[] {
  switch (r.api) {
    case "ok":
      return ["api=ok", `listed=${r.listed ? "yes" : "no"}`, `models=${r.models}`];
    case "not_configured":
      return ["api=not_configured", `reason=${r.reason}`];
    case "bad_response":
      return ["api=bad_response"];
    case "unreachable":
      return ["api=unreachable", `network=${r.network}`, `cause=${causeOf(r.cause)}`];
    default:
      return [`api=${r.api}`, `status=${r.status}`];
  }
}

/** Dòng trạng thái chính. */
export function aiCheckLine(i: AiCheckLineInput): string {
  return [
    "ai-check",
    levelOf(i.result),
    `provider=${i.provider}`,
    ...apiFields(i.result),
    `ms=${Math.max(0, Math.round(i.ms))}`,
    `hash=${i.hash !== null && HASH.test(i.hash) ? i.hash : "-"}`,
    `tlsEnv=${i.env.tlsEnv}`,
    `proxyEnv=${i.env.proxyEnv}`,
    `systemCa=${i.env.systemCa ? "yes" : "no"}`,
    `data=${i.data}`,
  ].join(" ");
}

/** Dòng gợi ý (chỉ với `unreachable`): câu ASCII của `NETWORK_HINTS` (AI core). */
export const hintLine = (hint: string): string => `ai-check hint ${hint}`;

export const storageFailLine = (reason: StorageReason, data: DataSource): string => `ai-check FAIL storage:${reason} data=${data}`;

export const argsFailLine = (code: "bad_args" | "data_dir_invalid", data?: DataSource): string => `ai-check FAIL ${code}${data !== undefined ? ` data=${data}` : ""}`;

export const AI_CHECK_USAGE = [
  "Cách dùng: pnpm -s ai-check [--data-dir <đường dẫn tuyệt đối>]",
  "Gọi thử LiteLLM (GET /v1/models, không tốn token) bằng base URL + key đã lưu của app; mở app.db chỉ đọc.",
  "Exit: 0 = OK/WARN/SKIP, 1 = FAIL, 2 = tham số sai.",
].join("\n");
