import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AesGcmSecretCipher } from "../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { FileMasterKeyStore } from "../../../shared/infrastructure/secrets/file-master-key-store.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteDatabaseBackup } from "../../../shared/infrastructure/sqlite/sqlite-database-backup.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { systemClock } from "../../../shared/ports/clock.port.ts";
import type { SealContext } from "../../../shared/ports/secret-cipher.port.ts";
import { PACK_SOURCE_ROOTS } from "../domain/pack-source.ts";
import { serializeServiceConfig } from "../domain/service-config.ts";
import { servicePlatform } from "../domain/service-platform.ts";
import { NodeMovePackageBuilder } from "../infrastructure/move-package/node-move-package-builder.ts";
import { NodeDirLock } from "../infrastructure/node-dir-lock.ts";
import { NodeInstallFiles } from "../infrastructure/node-install-files.ts";
import type { MovePackageBuilder } from "../move-package-builder.port.ts";
import { PackService } from "../pack-service.ts";
import { FakeAppProbe, FakeAppProcesses, FakeTaskScheduler } from "./fakes.ts";
import { AI_KEY, fastKey, OLD_HOST, PASSPHRASE } from "./move-package-fixture.ts";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const REPO = path.resolve(SRC, "../../..");
export const OLD_RELEASE = "20261224-101500";
/** Token gài ở các file không được vào phần để rõ. */
export const RELEASE_TOKENS = ["token-claude-gai-san", "token-dotenv-gai-san", "token-settings-local-gai-san"];

/** App giả của máy cũ: giữ `instance.lock`, ghi DB liên tục ở chế độ WAL, báo số hàng đã commit. Bị dừng cứng như trên Windows. */
const WRITER = `
const { acquireInstanceLock } = await import(process.env.SRC + "/shared/infrastructure/instance-lock.ts");
const { DatabaseSync } = await import("node:sqlite");
const lock = acquireInstanceLock(process.env.DATA, { now: () => new Date() });
if (!lock.ok) { console.log("bận"); process.exit(1); }
const db = new DatabaseSync(process.env.DATA + "/app.db");
db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE IF NOT EXISTS viec_thu (n INTEGER)");
let n = 0;
setInterval(() => { db.prepare("INSERT INTO viec_thu VALUES (?)").run(++n); console.log(n); }, 5);
`;

/**
 * Máy "Windows cũ" trên thư mục tạm, để chạy `pack` thật trên Linux (183): release là mã nguồn thật của repo kèm vài file mang token,
 * SQLite và khoá chủ thật, app là một process thật đang ghi DB, `tar` thật. Giả: Task Scheduler, bàn phím.
 */
export async function makeOldMachine(base: string, secretContext: SealContext, cleanups: Array<() => void>, port: number) {
  const root = path.join(base, "bridge-tools-cu");
  const release = path.join(root, "releases", OLD_RELEASE);
  const dataDir = path.join(base, "du-lieu-cu");
  const downloads = path.join(base, "Tải về cũ");
  const settings = path.join(base, "s.json");
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const tracked = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...PACK_SOURCE_ROOTS, ".claude"], { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0");
  // `existsSync`: file vừa bị xoá mà chưa commit vẫn còn trong danh sách của git.
  const present = tracked.filter((file) => file !== "" && fs.existsSync(path.join(REPO, file)));
  for (const dir of new Set(present.map((file) => path.dirname(file)))) fs.mkdirSync(path.join(release, dir), { recursive: true });
  for (const file of present) fs.copyFileSync(path.join(REPO, file), path.join(release, file));
  write(path.join(release, "config/claude-cli.local.json"), JSON.stringify({ command: "C:\\Users\\an\\claude.exe", args: ["--settings", settings], env: { ANTHROPIC_AUTH_TOKEN: RELEASE_TOKENS[0] } }));
  write(path.join(release, ".env"), `X=${RELEASE_TOKENS[1]}`);
  write(path.join(release, "apps/app/.env.local"), `X=${RELEASE_TOKENS[1]}`);
  write(path.join(release, ".claude/settings.local.json"), RELEASE_TOKENS[2]!);
  write(path.join(release, "node_modules/x/index.js"), "");
  write(path.join(release, "apps/app/web/dist/index.html"), "");
  write(path.join(release, "build-info.json"), JSON.stringify({ version: OLD_RELEASE, commit: "abc1234" }));
  write(settings, '{"env":{"X":"token-settings-gai-san"}}');
  write(path.join(root, "current.txt"), OLD_RELEASE);
  write(path.join(root, "service.json"), serializeServiceConfig({ port, nodePath: "C:\\Program Files\\nodejs\\node.exe", taskName: "Bridge Tools", env: { GH_HOST: OLD_HOST, APP_DATA_DIR: dataDir, NODE_EXTRA_CA_CERTS: "C:\\Users\\an\\ca.pem" }, installedAt: "2026-12-03T10:15:00.000Z" }));
  write(path.join(root, "logs", "service.log"), "[launcher] dòng log cài gài sẵn\n");
  write(path.join(dataDir, "logs", "app.log"), "[poll] OK dòng log app gài sẵn\n");
  write(path.join(dataDir, "config.json"), JSON.stringify({ lan: { enabled: true, hosts: ["MAY-CU"] } }));

  const masterKeys = new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock);
  const db = openAppStorage({ path: path.join(dataDir, "app.db") });
  new SqliteSettingStore(db).set("thu.key", new AesGcmSecretCipher(masterKeys).seal(AI_KEY, secretContext).sealed);
  new SqliteSettingStore(db).set("thu.project", "Dự án Bí Mật");
  db.close();

  const scheduler = new FakeTaskScheduler();
  const processes = new FakeAppProcesses();
  const probe = new FakeAppProbe();
  /** Số hàng cuối cùng app báo đã commit. */
  const written = { last: 0 };
  let kill = (): void => {};
  const startApp = async () => {
    const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "--import", "tsx", "--input-type=module", "-e", WRITER], { env: { ...process.env, SRC, DATA: dataDir }, stdio: ["ignore", "pipe", "inherit"] });
    kill = () => void child.kill("SIGKILL");
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      for (const line of text.split("\n")) if (/^\d+$/.test(line)) written.last = Number(line);
    });
    await new Promise((resolve) => child.stdout.once("data", resolve));
    scheduler.state = "running";
    probe.set("app");
  };
  cleanups.push(() => kill());
  scheduler.onEnd = () => {
    kill();
    probe.set("none");
  };
  const restarts = { count: 0 };
  scheduler.onRun = () => {
    restarts.count++;
    probe.set("app");
  };
  await startApp();

  const real = new NodeMovePackageBuilder({ tar: "tar", deriveKey: fastKey });
  const pack = async (wrap: (builder: MovePackageBuilder) => MovePackageBuilder = (b) => b) => {
    const lines: string[] = [];
    const exitCode = await new PackService({
      platform: servicePlatform("darwin")!,
      scheduler,
      processes,
      probe,
      files: new NodeInstallFiles(),
      clock: systemClock,
      sleeper: { sleep: (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 20))) },
      folders: { downloads: async () => downloads, desktop: async () => null },
      confirm: { ask: async () => true },
      database: new SqliteDatabaseBackup(),
      dirLock: new NodeDirLock(systemClock),
      builder: wrap(real),
      prompt: { ask: async () => ({ kind: "text", text: PASSPHRASE }) },
      interrupts: { hold: () => ({ interrupted: () => false, release: () => {} }) },
      readMasterKey: (dir) => new FileMasterKeyStore(dir, systemClock).read(),
      out: (line) => void lines.push(line),
    }).execute({ platform: "win32", env: { HTTPS_PROXY: "http://u:mat-khau-proxy@proxy" }, homedir: base, tzOffsetMinutes: 0 }, root);
    return { exitCode, lines };
  };
  return { root, dataDir, downloads, scheduler, written, restarts, real, pack };
}
