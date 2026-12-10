/**
 * Tuỳ chọn và env CỐ ĐỊNH của phép thử Agent SDK (064, D-3). Thuần: không I/O.
 * Phép thử không phải provider; bộ tuỳ chọn là để phép thử sạch, không phải kết luận về khoá phiên (065).
 */

/** Một câu cố định, không chứa dữ liệu công ty. */
export const SDK_PROBE_PROMPT = "Reply with exactly one word: ok";

export type CredentialVar = "ANTHROPIC_AUTH_TOKEN" | "ANTHROPIC_API_KEY";
export type SettingSourcesMode = "none" | "default";

export type AgentSdkOptions = {
  tools: string[];
  maxTurns: number;
  persistSession: boolean;
  strictMcpConfig: boolean;
  settingSources?: ("user" | "project" | "local")[];
  cwd: string;
  env: Record<string, string>;
  model: string;
  abortController: AbortController;
  pathToClaudeCodeExecutable?: string;
  stderr: (data: string) => void;
};

export type ProbeCallInput = {
  credentialVar: CredentialVar;
  token: string;
  baseUrl: string;
  settingSources: SettingSourcesMode;
  model: string;
  timeoutMs: number;
  claudePath?: string;
  passthroughEnv: Record<string, string>;
  onStderr?: (data: string) => void;
};

const PASSTHROUGH_NAMES = [
  "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR",
  "USERPROFILE", "HOME", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA",
  "PROGRAMFILES", "PROGRAMFILES(X86)", "USERNAME", "LANG", "LC_ALL",
  "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "ALL_PROXY",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_USE_ENV_PROXY",
] as const;
const PASSTHROUGH_SET: ReadonlySet<string> = new Set(PASSTHROUGH_NAMES);

/** Chỉ các biến hệ thống/proxy/CA trong danh sách cho phép (so tên không phân biệt hoa thường); không bao giờ ANTHROPIC_… hay CLAUDE_…. */
export function collectPassthroughEnv(parentEnv: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parentEnv)) {
    if (v !== undefined && PASSTHROUGH_SET.has(k.toUpperCase())) out[k] = v;
  }
  return out;
}

/** Tên (không giá trị) các biến ANTHROPIC_… hay CLAUDE_… có trong process cha, sắp xếp. */
export function parentClaudeEnvNames(parentEnv: Record<string, string | undefined>): string[] {
  return Object.keys(parentEnv)
    .filter((k) => /^(ANTHROPIC|CLAUDE)_[A-Z0-9_]{1,56}$/.test(k) && parentEnv[k] !== undefined)
    .sort();
}

/** env THAY HẲN env của process con: passthrough + đúng một credential + base URL + cờ giảm lưu lượng. */
export function buildProbeEnv(input: Pick<ProbeCallInput, "credentialVar" | "token" | "baseUrl" | "passthroughEnv">): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.passthroughEnv)) {
    if (!/^(ANTHROPIC|CLAUDE)_/i.test(k)) env[k] = v;
  }
  env.ANTHROPIC_BASE_URL = input.baseUrl;
  env[input.credentialVar] = input.token;
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = "1";
  return env;
}

export function buildProbeOptions(
  input: ProbeCallInput,
  extra: { cwd: string; abortController: AbortController; stderr: (data: string) => void },
): AgentSdkOptions {
  return {
    tools: [],
    maxTurns: 1,
    persistSession: false,
    strictMcpConfig: true,
    ...(input.settingSources === "none" ? { settingSources: [] } : {}),
    cwd: extra.cwd,
    env: buildProbeEnv(input),
    model: input.model,
    abortController: extra.abortController,
    ...(input.claudePath ? { pathToClaudeCodeExecutable: input.claudePath } : {}),
    stderr: extra.stderr,
  };
}

/** Thay mọi lần xuất hiện của bí mật bằng `***` (kể cả dạng đã mã hoá URL). */
export function redactSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) {
    if (!s) continue;
    for (const form of new Set([s, encodeURIComponent(s)])) out = out.split(form).join("***");
  }
  return out;
}

const SAFE_ID = /^[A-Za-z0-9._:/-]{1,64}$/;
/** Chuỗi định danh an toàn để in (phiên bản, model); khác thì `custom`. */
export function safeId(value: unknown): string {
  return typeof value === "string" && SAFE_ID.test(value) && !value.includes("://") ? value : "custom";
}

const CLAUDE_ID = /^(anthropic\/)?claude-[a-z0-9][a-z0-9.-]{0,62}$/;
const ALIASES: ReadonlySet<string> = new Set(["sonnet", "opus", "haiku"]);
/** Id Claude công khai (được in tên). */
export function isPublicClaudeId(name: string): boolean {
  return CLAUDE_ID.test(name);
}
/** Id Claude công khai hoặc alias `sonnet|opus|haiku`. */
export function isPublicClaudeIdOrAlias(name: string): boolean {
  return CLAUDE_ID.test(name) || ALIASES.has(name);
}
