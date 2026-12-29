/**
 * Nguồn session (200, ADR-0080): một thư mục transcript trên chính máy này. Kiểm hoàn toàn bằng chữ, **trước** khi chạm hệ file:
 * trên Windows, chỉ hỏi "có tồn tại" với UNC tới máy lạ cũng đủ làm máy tự xác thực tới đó.
 */
export type SourceEnvironment = "windows" | "wsl" | "mac" | "linux";

export interface SessionSource {
  readonly path: string;
  readonly environment: SourceEnvironment;
  /** Chỉ có khi `environment` là `wsl`. */
  readonly distro: string | null;
  readonly separator: "\\" | "/";
}

export type SourceRejection =
  | "empty"
  | "too_long"
  | "invalid_char"
  | "dot_segment"
  | "not_absolute"
  /** `~`, `%USERPROFILE%`, `$HOME`: ký hiệu mà shell chưa đổi thành đường dẫn thật. */
  | "unexpanded"
  | "wrong_platform"
  | "network_path"
  | "device_path"
  | "distro_invalid"
  | "too_broad";

export type SessionSourceResult = { readonly ok: true; readonly source: SessionSource; /** Đã thêm lại dấu phân cách bị mất ở đầu. */ readonly repaired?: true } | { readonly ok: false; readonly reason: SourceRejection };

const MAX_PATH_CHARS = 1024;
const WSL_HOSTS = ["wsl.localhost", "wsl$"];
const DISTRO = /^[A-Za-z0-9._-]{1,64}$/;

const reject = (reason: SourceRejection): SessionSourceResult => ({ ok: false, reason });
const CONTROL = /[\u0000-\u001f\u007f]/;
const hasDotSegment = (segments: readonly string[]): boolean => segments.some((s) => s === "." || s === "..");

/** `platform` là `process.platform`. Hệ lạ được coi như Linux. */
export function parseSessionSource(raw: string, platform: string): SessionSourceResult {
  const text = raw.trim();
  if (text === "") return reject("empty");
  if (text.length > MAX_PATH_CHARS) return reject("too_long");
  if (CONTROL.test(text)) return reject("invalid_char");
  if (/^(?:~|%\w+%|\$(?:env:)?\w+|\$\{\w+\})(?:[\\/]|$)/i.test(text)) return reject("unexpanded");
  return platform === "win32" ? parseWindows(text) : parsePosix(text, platform === "darwin" ? "mac" : "linux");
}

function parsePosix(text: string, environment: "mac" | "linux"): SessionSourceResult {
  if (/^[A-Za-z]:[\\/]/.test(text) || text.startsWith("\\")) return reject("wrong_platform");
  if (text.startsWith("//")) return reject("network_path");
  if (!text.startsWith("/")) return reject("not_absolute");
  const segments = text.split("/").filter((s) => s !== "");
  if (hasDotSegment(segments)) return reject("dot_segment");
  if (segments.length === 0) return reject("too_broad");
  return { ok: true, source: { path: `/${segments.join("/")}`, environment, distro: null, separator: "/" } };
}

function parseWindows(text: string): SessionSourceResult {
  // pnpm trên Windows nhân đôi mỗi dấu `\` trong tham số, nên dấu phân cách lặp được gộp lại trước mọi phép kiểm.
  const slashed = text.replaceAll("/", "\\");
  const segments = slashed.split("\\").filter((s) => s !== "");
  // Shell hay nuốt mất một hoặc cả hai dấu `\` ở đầu. Chỉ thêm lại khi máy đúng là WSL; tên máy khác thì không bao giờ đoán (ADR-0080).
  const repaired = !slashed.startsWith("\\\\") && WSL_HOSTS.includes((segments[0] ?? "").toLowerCase());
  const unc = repaired || slashed.startsWith("\\\\");
  if (unc) {
    const [host = "", distro = "", ...rest] = segments;
    if (host === "?" || host === ".") return reject("device_path");
    if (!WSL_HOSTS.includes(host.toLowerCase())) return reject("network_path");
    if (hasDotSegment([distro, ...rest])) return reject("dot_segment");
    if (!DISTRO.test(distro)) return reject("distro_invalid");
    if (rest.some((s) => /[<>:"|?*]/.test(s))) return reject("invalid_char");
    if (rest.length === 0) return reject("too_broad");
    return { ok: true, source: { path: `\\\\${host}\\${[distro, ...rest].join("\\")}`, environment: "wsl", distro, separator: "\\" }, ...(repaired ? { repaired } : {}) };
  }
  if (slashed.startsWith("\\")) return reject(text.startsWith("/") ? "wrong_platform" : "not_absolute");
  const [drive = "", ...rest] = segments;
  if (!/^[A-Za-z]:$/.test(drive)) return reject("not_absolute");
  if (hasDotSegment(rest)) return reject("dot_segment");
  if (rest.some((s) => /[<>:"|?*]/.test(s))) return reject("invalid_char");
  if (rest.length === 0) return reject("too_broad");
  return { ok: true, source: { path: `${drive}\\${rest.join("\\")}`, environment: "windows", distro: null, separator: "\\" } };
}

export const childPath = (source: SessionSource, parent: string, name: string): string => `${parent}${source.separator}${name}`;
