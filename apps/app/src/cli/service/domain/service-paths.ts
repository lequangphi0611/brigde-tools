import path from "node:path";

const w = path.win32;

/** Đường dẫn trong thư mục cài (Windows). */
export const servicePaths = {
  serviceJson: (root: string) => w.join(root, "service.json"),
  currentTxt: (root: string) => w.join(root, "current.txt"),
  launcher: (root: string) => w.join(root, "launcher.mjs"),
  bridgeToolsCmd: (root: string) => w.join(root, "bridge-tools.cmd"),
  installLog: (root: string) => w.join(root, "logs", "install.log"),
  serviceLog: (root: string) => w.join(root, "logs", "service.log"),
  releases: (root: string) => w.join(root, "releases"),
  release: (root: string, id: string) => w.join(root, "releases", id),
  buildInfo: (root: string, id: string) => w.join(root, "releases", id, "build-info.json"),
  // 020b
  deployJson: (root: string) => w.join(root, "deploy.json"),
  deployLock: (root: string) => w.join(root, "deploy.lock"),
  releaseLauncher: (root: string, id: string) => w.join(root, "releases", id, "scripts", "service", "launcher.mjs"),
  releaseMigrations: (root: string, id: string) => w.join(root, "releases", id, "apps", "app", "src", "shared", "infrastructure", "sqlite", "migrations"),
  releaseConfigDir: (root: string, id: string) => w.join(root, "releases", id, "config"),
  /** Thư mục bản sao DB và file trong `dataDir`. */
  backups: (dataDir: string) => w.join(dataDir, "backups"),
  backupFile: (dataDir: string, name: string) => w.join(dataDir, "backups", name),
  dbFile: (dataDir: string) => w.join(dataDir, "app.db"),
};
