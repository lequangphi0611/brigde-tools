import path from "node:path";

/** Định dạng gói chuyển máy (180, ADR-0074): bản kê để rõ, tên các phần, chỗ ghi ra. Thuần, không I/O. */

export const MOVE_FORMAT = 1;
export const MOVE_NAME_PATTERN = /^bridge-tools-move-\d{8}-\d{6}$/;
export const MANIFEST_FILE = "manifest.json";
export const MANIFEST_MAX_BYTES = 1024 * 1024;
export const SOURCE_DIR = "source";
export const DATA_DIR = "data";
export const SETUP_SCRIPT = "setup-mac.sh";

export const SALT_BYTES = 16;
/** Tham số suy khoá cố định theo phiên bản định dạng: phía đọc không nhận giá trị khác. */
export const MOVE_KDF = { name: "scrypt", N: 2 ** 17, r: 8, p: 1 } as const;

/** Phần kiểm: SHA-256 của các byte của bản kê. Không có trong `parts`. */
export const CHECK_PART = "check";
export const CHECK_BYTES = 32;

/** Nonce và tag GCM ở hai đầu mỗi file niêm phong. */
export const SEAL_OVERHEAD_BYTES = 12 + 16;
/** Giới hạn của một lần mã hoá GCM. */
export const MAX_PART_BYTES = 2 ** 36 - 32;

const REQUIRED_PARTS = ["origin.json", "app.db", "config.json", "service.json"] as const;
const OPTIONAL_PARTS = ["ai-master.key", "claude-cli.json", "claude-settings.json"] as const;
export type NamedPart = (typeof REQUIRED_PARTS)[number] | (typeof OPTIONAL_PARTS)[number];

/** Tên file của cấu hình `--settings` trong `dataDir` của máy mới. */
export const CLAUDE_SETTINGS_FILE = "claude-settings.json";

const APP_LOG = /^app(?:\.\d{1,2})?\.log$/;
const SERVICE_LOG = /^(?:service|install|launchd)\.log(?:\.\d)?$/;

export type LogKind = "app" | "service";

/** Tên phần của một file log; `null` = không phải log của app, không đưa vào gói. */
export function logPartName(kind: LogKind, fileName: string): string | null {
  return (kind === "app" ? APP_LOG : SERVICE_LOG).test(fileName) ? `${kind}-log.${fileName}` : null;
}

function logOf(part: string): { kind: LogKind; file: string } | null {
  for (const kind of ["app", "service"] as const) {
    const prefix = `${kind}-log.`;
    if (part.startsWith(prefix) && logPartName(kind, part.slice(prefix.length)) !== null) return { kind, file: part.slice(prefix.length) };
  }
  return null;
}

export function isPartName(name: string): boolean {
  return ([...REQUIRED_PARTS, ...OPTIONAL_PARTS] as readonly string[]).includes(name) || logOf(name) !== null;
}

/**
 * Chỗ ghi của một phần, tương đối so với `dataDir`; `null` = chỉ đọc vào bộ nhớ, không chép thẳng.
 * Bảng cố định: gói không bao giờ quyết định đường dẫn (ADR-0074 mục 12).
 */
export function partTarget(part: string, packageName: string): string | null {
  if (part === "app.db") return "app.db";
  if (part === "ai-master.key") return path.posix.join("secrets", "ai-master.key");
  if (part === "claude-settings.json") return CLAUDE_SETTINGS_FILE;
  const log = logOf(part);
  return log ? path.posix.join("logs-old", packageName, log.kind, log.file) : null;
}

export interface MovePart {
  readonly name: string;
  /** Cỡ bản rõ (byte). */
  readonly size: number;
}

export interface MoveManifest {
  readonly name: string;
  /** 32 ký tự hex ngẫu nhiên. */
  readonly packageId: string;
  readonly createdAt: string;
  /** Id release đã đóng gói. */
  readonly appVersion: string;
  readonly commit: string | null;
  readonly salt: Uint8Array;
  readonly parts: readonly MovePart[];
}

export function serializeManifest(m: MoveManifest): string {
  const { name, packageId, createdAt, appVersion, commit, salt, parts } = m;
  const kdf = { ...MOVE_KDF, salt: Buffer.from(salt).toString("base64") };
  return JSON.stringify({ format: MOVE_FORMAT, name, packageId, createdAt, appVersion, commit, kdf, parts }, null, 2) + "\n";
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
    return isObject(raw) ? raw : null;
  } catch {
    return null;
  }
}

function parseSalt(kdf: unknown): Uint8Array | null {
  if (!isObject(kdf) || typeof kdf["salt"] !== "string") return null;
  if (kdf["name"] !== MOVE_KDF.name || kdf["N"] !== MOVE_KDF.N || kdf["r"] !== MOVE_KDF.r || kdf["p"] !== MOVE_KDF.p) return null;
  const salt = Buffer.from(kdf["salt"], "base64");
  return salt.length === SALT_BYTES && salt.toString("base64") === kdf["salt"] ? new Uint8Array(salt) : null;
}

function parseParts(raw: unknown): MovePart[] | null {
  if (!Array.isArray(raw)) return null;
  const parts: MovePart[] = [];
  for (const item of raw as unknown[]) {
    if (!isObject(item)) return null;
    const { name, size } = item;
    if (typeof name !== "string" || !isPartName(name) || parts.some((p) => p.name === name)) return null;
    if (typeof size !== "number" || !Number.isInteger(size) || size < 0 || size > MAX_PART_BYTES) return null;
    parts.push({ name, size });
  }
  return REQUIRED_PARTS.every((name) => parts.some((p) => p.name === name)) ? parts : null;
}

/** Bản kê sai dạng ở bất kỳ chỗ nào → null (`package_corrupt`). Chưa xác thực: chỉ tin sau khi so với phần `check`. */
export function parseManifest(text: string): MoveManifest | null {
  const r = parseJsonObject(text);
  if (!r || r["format"] !== MOVE_FORMAT) return null;
  const { name, packageId, createdAt, appVersion, commit } = r;
  const salt = parseSalt(r["kdf"]);
  const parts = parseParts(r["parts"]);
  if (!salt || !parts) return null;
  if (typeof name !== "string" || !MOVE_NAME_PATTERN.test(name)) return null;
  if (typeof packageId !== "string" || !/^[0-9a-f]{32}$/.test(packageId)) return null;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt)) || typeof appVersion !== "string") return null;
  if (commit !== null && (typeof commit !== "string" || !/^[0-9a-f]{7,40}$/.test(commit))) return null;
  return { name, packageId, createdAt, appVersion, commit, salt, parts };
}

/** Dữ liệu xác thực kèm: phần của gói khác, hay bị tráo tên, không mở được. */
export function partAad(packageId: string, part: string): string {
  return `bt-move:v${MOVE_FORMAT}:${packageId}:${part}`;
}

/** Biến CA/proxy mà máy cũ có thể đặt ở mức user (Windows: `setx`), nên không nằm trong `service.json`. */
export const NETWORK_ENV_NAMES: readonly string[] = ["NODE_EXTRA_CA_CERTS", "NODE_USE_SYSTEM_CA", "NODE_USE_ENV_PROXY", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY"];

/** Phần `origin.json`: thông tin về máy cũ cần để kiểm và nhắc. */
export interface MoveOrigin {
  /** Mã khoá chủ lúc đóng gói; `null` = máy cũ chưa có khoá chủ. */
  readonly masterKeyId: string | null;
  /** Tên (không giá trị) các biến trong `NETWORK_ENV_NAMES` đang đặt trên máy cũ. */
  readonly networkEnv: readonly string[];
}

export function serializeOrigin(origin: MoveOrigin): string {
  return JSON.stringify(origin) + "\n";
}

export function parseOrigin(text: string): MoveOrigin | null {
  const r = parseJsonObject(text);
  if (!r) return null;
  const { masterKeyId, networkEnv } = r;
  if (masterKeyId !== null && (typeof masterKeyId !== "string" || !/^[0-9a-f]{8}$/.test(masterKeyId))) return null;
  if (!Array.isArray(networkEnv) || !networkEnv.every((n) => typeof n === "string" && NETWORK_ENV_NAMES.includes(n))) return null;
  return { masterKeyId, networkEnv: networkEnv as string[] };
}
