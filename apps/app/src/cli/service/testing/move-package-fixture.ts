import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AesGcmSecretCipher } from "../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { FileMasterKeyStore } from "../../../shared/infrastructure/secrets/file-master-key-store.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { systemClock } from "../../../shared/ports/clock.port.ts";
import type { SealContext } from "../../../shared/ports/secret-cipher.port.ts";
import { logPartName, MOVE_FORMAT, serializeOrigin, type MoveOrigin } from "../domain/move-package.ts";
import { serializeServiceConfig } from "../domain/service-config.ts";
import { writeMovePackage, type MovePartSource } from "../infrastructure/move-package/move-package-writer.ts";
import type { DeriveKey } from "../infrastructure/move-package/sealed-file.ts";

/** Suy khoá nhanh cho test; scrypt thật có test riêng ở `move-package.test.ts`. */
export const fastKey: DeriveKey = async (passphrase, salt) => createHash("sha256").update(salt).update(passphrase.normalize("NFC")).digest();
export const PASSPHRASE = "mật khẩu gói thử nghiệm";
export const PACKAGE_NAME = "bridge-tools-move-20270102-030405";
export const OLD_HOST = "ghes.congty.example";
export const SECRET_CONTEXT: SealContext = { kind: { namespace: "ai", field: "token" }, subject: "app" };
export const AI_KEY = "sk-key-ai-gai-san-0123456789";

const REAL_MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "shared", "infrastructure", "sqlite", "migrations");

/** Các giá trị không được lộ ở phần để rõ của gói. */
export const PLANTED = [OLD_HOST, "MAY-CU", AI_KEY, "token-claude-gai-san", "token-settings-gai-san", "Dự án Bí Mật", "dòng log app gài sẵn", "dòng log cài gài sẵn", "C:\\Users\\an", "bt-master-v1"];

export interface OldMachineOptions {
  readonly port?: number;
  readonly env?: Readonly<Record<string, string>>;
  readonly origin?: Partial<MoveOrigin>;
  readonly config?: unknown;
  readonly claudeConfig?: unknown;
  readonly omit?: readonly string[];
  /** Sửa dữ liệu của máy cũ ngay trước khi niêm phong. */
  readonly tamper?: (oldDataDir: string) => void;
}

/**
 * Gói chuyển máy đã giải nén ở `<parent>/<PACKAGE_NAME>`, tạo từ một "máy Windows cũ" có DB SQLite thật (mọi migration) và một key đã niêm phong
 * bằng khoá chủ thật. Mã nguồn trong gói là tối thiểu, có đủ tên file migration.
 */
export async function makeMovePackage(parent: string, options: OldMachineOptions = {}) {
  const old = path.join(parent, "may-cu");
  const packageDir = path.join(parent, PACKAGE_NAME);
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const dbFile = path.join(old, "app.db");
  const masterKeys = new FileMasterKeyStore(path.join(old, "secrets"), systemClock);
  const db = openAppStorage({ path: dbFile });
  const sealed = new AesGcmSecretCipher(masterKeys).seal(AI_KEY, SECRET_CONTEXT);
  new SqliteSettingStore(db).set("thu.key", sealed.sealed);
  new SqliteSettingStore(db).set("thu.project", "Dự án Bí Mật");
  db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
  options.tamper?.(old);

  const config = options.config ?? { ghHost: "cu.example", claudeCliConfig: "C:\\Users\\an\\claude.json", pollIntervalMin: 7, lan: { enabled: true, hosts: ["MAY-CU"] } };
  const claude = options.claudeConfig ?? { command: "C:\\Users\\an\\.local\\bin\\claude.exe", args: ["--model", "sonnet", "--settings", "C:\\Users\\an\\s.json"], env: { ANTHROPIC_AUTH_TOKEN: "token-claude-gai-san" } };
  const service = { port: options.port ?? 4317, nodePath: "C:\\Program Files\\nodejs\\node.exe", taskName: "Bridge Tools", env: options.env ?? { GH_HOST: OLD_HOST, APP_DATA_DIR: "D:\\data", NODE_EXTRA_CA_CERTS: "C:\\Users\\an\\ca.pem", TZ: "Asia/Ho_Chi_Minh" }, installedAt: "2026-12-03T10:15:00.000Z" };
  write(path.join(old, "logs", "app.log"), "[poll] OK dòng log app gài sẵn\n");
  write(path.join(old, "logs", "app.1.log"), "");
  write(path.join(old, "service-logs", "service.log"), "[launcher] dòng log cài gài sẵn\n");

  const parts: MovePartSource[] = [
    { name: "origin.json", text: serializeOrigin({ masterKeyId: sealed.masterKey.keyId, networkEnv: ["HTTPS_PROXY", "NODE_EXTRA_CA_CERTS"], ...options.origin }) },
    { name: "app.db", file: dbFile },
    { name: "ai-master.key", file: path.join(old, "secrets", "ai-master.key") },
    { name: "config.json", text: typeof config === "string" ? config : JSON.stringify(config) },
    { name: "service.json", text: serializeServiceConfig(service) },
    { name: "claude-cli.json", text: JSON.stringify(claude) },
    { name: "claude-settings.json", text: '{"env":{"X":"token-settings-gai-san"}}' },
    ...["app.log", "app.1.log"].map((f) => ({ name: logPartName("app", f)!, file: path.join(old, "logs", f) })),
    { name: logPartName("service", "service.log")!, file: path.join(old, "service-logs", "service.log") },
  ];
  const sourceDir = path.join(packageDir, "source");
  for (const name of fs.readdirSync(REAL_MIGRATIONS)) write(path.join(sourceDir, "apps/app/src/shared/infrastructure/sqlite/migrations", name), "");
  for (const name of ["package.json", "pnpm-lock.yaml", "apps/app/src/main.ts", "apps/app/src/cli/service/main.ts"]) write(path.join(sourceDir, name), "{}");
  write(path.join(sourceDir, "config", "claude-cli.example.json"), "{}");
  const manifest = await writeMovePackage({
    packageDir,
    header: { name: PACKAGE_NAME, createdAt: "2027-01-02T03:04:05.000Z", appVersion: "20261224-101500", commit: "abc1234" },
    passphrase: PASSPHRASE,
    parts: parts.filter((p) => !options.omit?.includes(p.name)),
    deriveKey: fastKey,
  });
  return { packageDir, sourceDir, old, manifest, dbSha: sha256(dbFile), format: MOVE_FORMAT };
}

export function sha256(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Mọi file dưới `dir`, đường dẫn tương đối; rỗng khi không có thư mục. */
export function tree(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => path.relative(dir, path.join(e.parentPath, e.name))).sort();
}
