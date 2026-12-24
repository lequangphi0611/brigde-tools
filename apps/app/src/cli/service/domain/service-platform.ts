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
  /** Lối tắt deploy trên Desktop; `null` = nền này chưa có (182). */
  readonly shortcut: { readonly fileName: string; content(installRoot: string): string } | null;
}

const windows: ServicePlatform = {
  id: "win32",
  path: path.win32,
  paths: servicePaths,
  defaultInstallDir: () => DEFAULT_INSTALL_DIR,
  command: { fileName: "bridge-tools.cmd", script: bridgeToolsCmd },
  shortcut: { fileName: DEPLOY_SHORTCUT_FILE, content: deployShortcutCmd },
};

const macos: ServicePlatform = {
  id: "darwin",
  path: path.posix,
  paths: makeServicePaths(path.posix),
  defaultInstallDir: (home) => path.posix.join(home, "bridge-tools"),
  command: { fileName: "bridge-tools", mode: 0o755, script: bridgeToolsSh },
  shortcut: null,
};

/** `null` = nền chưa hỗ trợ (`unsupported_platform`). */
export function servicePlatform(platform: string): ServicePlatform | null {
  if (platform === "win32") return windows;
  if (platform === "darwin") return macos;
  return null;
}
