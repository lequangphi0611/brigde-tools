import path from "node:path";
import { serializeServiceConfig, type ServiceConfig } from "../domain/service-config.ts";
import { FakeDirLock, FakeInstallFiles, FakeZipArchive } from "./fakes.ts";
import { makeFakes, simulateApp } from "./setup.ts";

export const MAC_HOME = "/Users/an";
export const MAC_ROOT = `${MAC_HOME}/bridge-tools`;
export const MAC_DATA_DIR = `${MAC_HOME}/.local/share/gh-issue-translator`;
export const MAC_CONFIG: ServiceConfig = {
  port: 4317,
  nodePath: "/opt/homebrew/bin/node",
  taskName: "Bridge Tools",
  env: { PATH: "/opt/homebrew/bin:/usr/bin", APP_DATA_DIR: MAC_DATA_DIR, HTTPS_PROXY: "http://proxy" },
  installedAt: "2026-12-03T10:15:00.000Z",
};

/** Bản cài macOS đang chạy bản `current` (182): như `makeFakes({ installed: true })` nhưng đường dẫn posix. */
export function makeMacFakes(current: string) {
  const f = makeFakes();
  const files = new FakeInstallFiles(f.log, path.posix);
  const mac = { ...f, files, zip: new FakeZipArchive(files, f.log, path.posix), dirLock: new FakeDirLock(f.log, path.posix) };
  files.seed(`${MAC_ROOT}/service.json`, serializeServiceConfig(MAC_CONFIG));
  files.seed(`${MAC_ROOT}/current.txt`, current);
  files.seed(MAC_CONFIG.nodePath, "");
  files.ensureDir(MAC_DATA_DIR);
  f.folders.downloadsDir = `${MAC_HOME}/Downloads`;
  f.folders.desktopDir = `${MAC_HOME}/Desktop`;
  return mac;
}

/** `simulateApp` theo `current.txt` của bản cài macOS. */
export function simulateMacApp(f: ReturnType<typeof makeMacFakes>, options: { broken?: ReadonlySet<string> } = {}): void {
  simulateApp(f, { ...options, running: true, currentTxt: `${MAC_ROOT}/current.txt` });
}
