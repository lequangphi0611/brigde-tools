import path from "node:path";
import { bridgeToolsCmd } from "./bridge-tools-cmd.ts";
import { bridgeToolsSh } from "./bridge-tools-sh.ts";
import { DEPLOY_SHORTCUT_FILE, deployShortcutCmd } from "./deploy-shortcut.ts";
import { DEFAULT_INSTALL_DIR } from "./install-dir.ts";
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
  /** Lối tắt deploy trên Desktop; `null` = nền này chưa có (182). */
  readonly shortcut: { readonly fileName: string; content(installRoot: string): string } | null;
}

/** Mặc định của các use case không nhận nền tảng (test có sẵn, deploy và rollback trước 182). */
export const WINDOWS_PLATFORM: ServicePlatform = {
  id: "win32",
  path: path.win32,
  paths: servicePaths,
  defaultInstallDir: () => DEFAULT_INSTALL_DIR,
  command: { fileName: "bridge-tools.cmd", script: bridgeToolsCmd },
  taskDisabledHint: null,
  shortcut: { fileName: DEPLOY_SHORTCUT_FILE, content: deployShortcutCmd },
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
  shortcut: null,
};

/** `null` = nền chưa hỗ trợ (`unsupported_platform`). */
export function servicePlatform(platform: string): ServicePlatform | null {
  if (platform === "win32") return WINDOWS_PLATFORM;
  if (platform === "darwin") return macos;
  return null;
}
