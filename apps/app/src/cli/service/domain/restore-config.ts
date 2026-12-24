import path from "node:path";
import { CLAUDE_SETTINGS_FILE, NETWORK_ENV_NAMES } from "./move-package.ts";

/** Viết lại cấu hình của máy Windows cũ cho máy Mac (180, AC-9, AC-10). Thuần, không I/O. */

type Env = Readonly<Record<string, string | undefined>>;

/** Đường dẫn Windows (`C:\…`, `C:/…`, `\\máy\…`) đứng đầu giá trị hoặc sau dấu phân cách; URL không tính. */
const WINDOWS_PATH = /(?:^|[\s;=,"'])(?:[A-Za-z]:[\\/]|\\\\[^\\/\s])/;
export function hasWindowsPath(value: string): boolean {
  return WINDOWS_PATH.test(value);
}

const SECRET_NAME = /TOKEN|SECRET|PASSWORD|API_?KEY/i;
/** Luôn được máy mới tự đặt lại, nên bỏ mà không cần báo. */
const REPLACED_ENV = new Set(["GH_HOST", "APP_DATA_DIR", "PATH", "PORT"]);

export interface CarriedEnv {
  readonly env: Readonly<Record<string, string>>;
  /** Tên biến bị bỏ, để báo người dùng. */
  readonly dropped: readonly string[];
}

/** Biến của `service.json` cũ còn dùng được trên máy mới. Biến chứa token không được chép vào `service.json` (ADR-0075 mục 5). */
export function carriedServiceEnv(old: Readonly<Record<string, string>>): CarriedEnv {
  const env: Record<string, string> = {};
  const dropped: string[] = [];
  for (const [name, value] of Object.entries(old)) {
    if (REPLACED_ENV.has(name.toUpperCase())) continue;
    if (SECRET_NAME.test(name) || hasWindowsPath(value)) dropped.push(name);
    else env[name] = value;
  }
  return { env, dropped };
}

/** Biến mang sang mà phiên Terminal cũng có thì lấy của phiên. Tên so không phân biệt hoa/thường (`https_proxy`). */
export function preferSessionEnv(carried: Readonly<Record<string, string>>, session: Env): Record<string, string> {
  const bySession = new Map(Object.entries(session).flatMap(([name, value]) => (value ? [[name.toUpperCase(), value] as const] : [])));
  return Object.fromEntries(Object.entries(carried).map(([name, value]) => [name, session[name] || (bySession.get(name.toUpperCase()) ?? value)]));
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
    return isObject(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * `config.json` cho máy mới: bỏ `claudeCliConfig` (đường dẫn cũ; bản dùng thật nằm trong release), ghi máy chủ GitHub của `service.json` cũ
 * vào `ghHost` vì biến đó vẫn thắng khoá này trên máy cũ (181). Khoá khác giữ nguyên. Không phải object JSON → null.
 */
export function restoredAppConfig(text: string, oldGhHost: string | undefined): string | null {
  const raw = parseObject(text);
  if (!raw) return null;
  const { claudeCliConfig: _dropped, ...rest } = raw;
  return JSON.stringify({ ...rest, ...(oldGhHost?.trim() ? { ghHost: oldGhHost.trim() } : {}) }, null, 2) + "\n";
}

export interface ClaudeConfigInput {
  readonly text: string;
  /** Đường dẫn tuyệt đối tới `claude` trên máy mới. */
  readonly claudePath: string;
  /** File `--settings` đã khôi phục; null = gói không có. */
  readonly settingsPath: string | null;
}

export interface RestoredClaudeConfig {
  readonly text: string;
  readonly droppedEnv: readonly string[];
  /** Có chỗ không tự đổi được: người dùng phải xem lại. */
  readonly needsCheck: boolean;
}

const baseName = (command: string): string => path.win32.basename(command.trim()).toLowerCase();

/** Tách `--settings <x>` và `--settings=<x>` khỏi các tham số khác; giữ thứ tự. */
function splitSettings(args: readonly string[]): { readonly arg: string; readonly isSettings: boolean }[] {
  const out: { arg: string; isSettings: boolean }[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const inline = /^--settings=(.*)$/is.exec(arg);
    if (inline) out.push({ arg: inline[1]!, isSettings: true });
    else if (arg.toLowerCase() === "--settings" && i + 1 < args.length) out.push({ arg: args[++i]!, isSettings: true });
    else out.push({ arg, isSettings: false });
  }
  return out;
}

/** `--settings` nhận cả JSON viết thẳng, không chỉ đường dẫn. */
const isInlineJson = (value: string): boolean => value.trimStart().startsWith("{");

/** Thay đường dẫn của `--settings`. JSON viết thẳng thì giữ. */
function replaceSettings(args: readonly string[], settingsPath: string | null): { args: string[]; lost: boolean } {
  const out: string[] = [];
  let lost = false;
  for (const { arg, isSettings } of splitSettings(args)) {
    if (!isSettings) out.push(arg);
    else if (isInlineJson(arg)) out.push("--settings", arg);
    else if (settingsPath !== null) out.push("--settings", settingsPath);
    else lost = true;
  }
  return { args: out, lost };
}

const stringArgs = (raw: Readonly<Record<string, unknown>>): string[] => (Array.isArray(raw["args"]) ? raw["args"].filter((a): a is string => typeof a === "string") : []);

/** (183) File mà `--settings` của cấu hình Claude CLI trỏ tới (cái cuối thắng); null = không trỏ tới file nào. */
export function claudeSettingsFile(text: string): string | null {
  const raw = parseObject(text);
  return (raw && splitSettings(stringArgs(raw)).filter(({ arg, isSettings }) => isSettings && arg.trim() !== "" && !isInlineJson(arg)).at(-1)?.arg) ?? null;
}

/** Cấu hình cách gọi Claude CLI (ADR-0003) cho máy mới. Không phải object JSON → null. */
export function restoredClaudeConfig({ text, claudePath, settingsPath }: ClaudeConfigInput): RestoredClaudeConfig | null {
  const raw = parseObject(text);
  if (!raw) return null;
  let args = stringArgs(raw);
  // Bản npm trên Windows: `node` kèm `cli.js` ở đầu args. Máy mới gọi thẳng `claude`.
  const viaNode = typeof raw["command"] === "string" && /^node(?:\.exe)?$/.test(baseName(raw["command"]));
  if (viaNode && args[0] !== undefined && /\.[cm]?js$/i.test(args[0])) args = args.slice(1);
  const settings = replaceSettings(args, settingsPath);

  const droppedEnv: string[] = [];
  const env = isObject(raw["env"])
    ? Object.fromEntries(
        Object.entries(raw["env"]).filter(([name, value]) => {
          const keep = typeof value !== "string" || !hasWindowsPath(value);
          if (!keep) droppedEnv.push(name);
          return keep;
        }),
      )
    : undefined;
  const restored = { ...raw, command: claudePath, args: settings.args, ...(env ? { env } : {}) };
  return { text: JSON.stringify(restored, null, 2) + "\n", droppedEnv, needsCheck: settings.lost || settings.args.some((a) => a !== settingsPath && hasWindowsPath(a)) };
}

export function claudeSettingsPath(dataDir: string): string {
  return path.posix.join(dataDir, CLAUDE_SETTINGS_FILE);
}

/** (183) Tên (không giá trị) các biến CA/proxy đang đặt. Tên so không phân biệt hoa/thường. */
export function presentNetworkEnv(env: Env): string[] {
  const has = new Set(Object.entries(env).flatMap(([name, value]) => (value ? [name.toUpperCase()] : [])));
  return NETWORK_ENV_NAMES.filter((name) => has.has(name));
}

/** Tên biến CA/proxy máy cũ có mà app trên máy này không nhận được (`env` của `service.json` đã cài). */
export function missingNetworkEnv(old: readonly string[], installed: Env): string[] {
  const has = presentNetworkEnv(installed);
  return NETWORK_ENV_NAMES.filter((name) => old.includes(name) && !has.includes(name));
}
