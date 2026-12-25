import path from "node:path";
import { durablePathDirs } from "./session-path.ts";

/** Biến được chép từ phiên cài vào `service.json` trên macOS. Danh sách cố định; biến chứa token không bao giờ có ở đây. */
const COPIED_ENV = [
  "NODE_EXTRA_CA_CERTS",
  "NODE_USE_SYSTEM_CA",
  "NODE_USE_ENV_PROXY",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "https_proxy",
  "http_proxy",
  "no_proxy",
  "GH_CONFIG_DIR",
  "XDG_CONFIG_HOME",
  "CLAUDE_CONFIG_DIR",
] as const;

export interface DarwinServiceEnvInput {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homedir: string;
  readonly sourceDir: string;
  /** Kết quả `pickNodePath`. */
  readonly nodePath: string;
  readonly execPath: string;
  /** `dataDir` đã dùng khi kiểm trước. */
  readonly dataDir: string;
  /** `GH_HOST` của phiên, nếu có. */
  readonly ghHost?: string | undefined;
}

/** `service.json.env` trên macOS (179, AC-3): launchd không đọc PATH và biến của Terminal. */
export function darwinServiceEnv(input: DarwinServiceEnvInput): Record<string, string> {
  const { env, homedir, sourceDir, nodePath, execPath, dataDir, ghHost } = input;
  const dirs = [
    path.posix.dirname(nodePath),
    path.posix.dirname(execPath),
    ...(env["PATH"] ?? "").split(":"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    path.posix.join(homedir, ".local", "bin"),
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ];
  const copied = COPIED_ENV.flatMap((key) => {
    const value = env[key];
    return value ? [[key, value] as const] : [];
  });
  return {
    PATH: durablePathDirs(dirs, sourceDir).join(":"),
    APP_DATA_DIR: dataDir,
    ...(ghHost ? { GH_HOST: ghHost } : {}),
    ...Object.fromEntries(copied),
  };
}

/**
 * Biến cho pnpm lúc `deploy` trên macOS (182): biến của phiên, phủ bằng `service.json.env` (lối tắt hoặc Terminal mới có thể
 * thiếu proxy, CA); `PATH` là PATH đã ghi lúc cài rồi tới PATH của phiên.
 */
export function darwinPackageEnv(session: Readonly<Record<string, string | undefined>>, serviceEnv: Readonly<Record<string, string>>): Record<string, string | undefined> {
  return { ...session, ...serviceEnv, PATH: [serviceEnv["PATH"], session["PATH"]].filter(Boolean).join(":") };
}
