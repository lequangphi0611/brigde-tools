import path from "node:path";
import { bridgeToolsCmd } from "./bridge-tools-cmd.ts";
import { bridgeToolsSh } from "./bridge-tools-sh.ts";
import {
  DEPLOY_SHORTCUT_FILE,
  deployShortcutCmd,
  deployShortcutCommand,
  isOurDeployShortcut,
  isOurDeployShortcutCommand,
  MAC_DEPLOY_SHORTCUT_FILE,
} from "./deploy-shortcut.ts";
import { DEFAULT_INSTALL_DIR } from "./install-dir.ts";
import { darwinPackageEnv } from "./service-env.ts";
import { makeServicePaths, servicePaths, type ServicePaths } from "./service-paths.ts";

/** Phần khác nhau giữa hai hệ điều hành của CLI `service` (179, ADR-0075). Object thuần. */
export interface ServicePlatform {
  readonly id: "win32" | "darwin";
  readonly path: path.PlatformPath;
  readonly paths: ServicePaths;
  defaultInstallDir(home: string): string;
  /** File lệnh vận hành trong thư mục cài. */
  readonly command: { readonly fileName: string; readonly mode?: number; script(nodePath: string): string };
  /** Quyền của `service.json`; không đặt = mặc định của hệ. */
  readonly serviceJsonMode?: number;
  /** Dòng chỉ chỗ bật lại khi tác vụ chạy nền bị tắt; `null` = không in. */
  readonly taskDisabledHint: string | null;
  /** Lối tắt deploy trên Desktop. `isOurs`: file do lệnh cài của đúng `installRoot` ghi. */
  readonly shortcut: { readonly fileName: string; readonly mode?: number; content(installRoot: string): string; isOurs(text: string, installRoot: string): boolean };
  /** Đường dẫn đầy đủ, không phụ thuộc thư mục hay ổ đĩa hiện tại (đối số zip của `deploy`). */
  isFullPath(p: string): boolean;
  /** Biến môi trường của pnpm lúc `deploy`; `null` = dùng biến của phiên. */
  packageEnv(session: Readonly<Record<string, string | undefined>>, serviceEnv: Readonly<Record<string, string>>): Record<string, string | undefined> | null;
  /** `deploy`/`rollback` phải kiểm node đã ghi lúc cài còn không: lệnh `bridge-tools` chạy được cả khi nó đã mất (182). */
  readonly checksNodePath: boolean;
}

/** Mặc định của các use case không nhận nền tảng (test có sẵn). */
export const WINDOWS_PLATFORM: ServicePlatform = {
  id: "win32",
  path: path.win32,
  paths: servicePaths,
  defaultInstallDir: () => DEFAULT_INSTALL_DIR,
  command: { fileName: "bridge-tools.cmd", script: bridgeToolsCmd },
  taskDisabledHint: null,
  shortcut: { fileName: DEPLOY_SHORTCUT_FILE, content: deployShortcutCmd, isOurs: isOurDeployShortcut },
  // Ổ đĩa + `\` hoặc UNC (`\\server\share`); `\x` (gốc ổ hiện tại) và `C:x` (cwd theo ổ) không đủ.
  isFullPath: (p) => /^[A-Za-z]:[\\/]/.test(p) || /^[\\/]{2}[^\\/]/.test(p),
  packageEnv: () => null,
  checksNodePath: false,
};

const macos: ServicePlatform = {
  id: "darwin",
  path: path.posix,
  paths: makeServicePaths(path.posix),
  defaultInstallDir: (home) => path.posix.join(home, "bridge-tools"),
  command: { fileName: "bridge-tools", mode: 0o755, script: bridgeToolsSh },
  // Có thể chứa proxy kèm mật khẩu (ADR-0075).
  serviceJsonMode: 0o600,
  taskDisabledHint: "bật lại trong System Settings > General > Login Items & Extensions, rồi chạy lại start",
  shortcut: { fileName: MAC_DEPLOY_SHORTCUT_FILE, mode: 0o755, content: deployShortcutCommand, isOurs: isOurDeployShortcutCommand },
  isFullPath: (p) => path.posix.isAbsolute(p),
  packageEnv: darwinPackageEnv,
  checksNodePath: true,
};

/** `null` = nền chưa hỗ trợ (`unsupported_platform`). */
export function servicePlatform(platform: string): ServicePlatform | null {
  if (platform === "win32") return WINDOWS_PLATFORM;
  if (platform === "darwin") return macos;
  return null;
}
