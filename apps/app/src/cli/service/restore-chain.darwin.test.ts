import { spawn } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { FileMasterKeyStore } from "../../shared/infrastructure/secrets/file-master-key-store.ts";
import { openAppStorage } from "../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { systemClock } from "../../shared/ports/clock.port.ts";
import type { SealContext } from "../../shared/ports/secret-cipher.port.ts";
import { NodeMovePackageReader } from "./infrastructure/move-package/node-move-package-reader.ts";
import { NodeDirLock } from "./infrastructure/node-dir-lock.ts";
import { NodeRestoreTarget } from "./infrastructure/node-restore-target.ts";
import { PnpmPackageManager } from "./infrastructure/pnpm-package-manager.ts";
import { InstallService } from "./install-service.ts";
import { RestoreService } from "./restore-service.ts";
import { makeMac, survivors } from "./testing/fake-mac.ts";
import { AI_KEY, fastKey, makeMovePackage, OLD_HOST, PACKAGE_NAME, PASSPHRASE, PLANTED, sha256, tree } from "./testing/move-package-fixture.ts";
import { UninstallService } from "./uninstall-service.ts";

/** Loại bí mật khai ở test, không ở fixture dùng chung: L16 (`architecture.test.ts`). */
const SECRET_CONTEXT: SealContext = { kind: { namespace: "ai", field: "token" }, subject: "app" };

// Khứ hồi trên Linux (180 bước 5): gói thật từ SQLite và khoá chủ thật, InstallService, launcher, HTTP thật; giả: launchctl, pnpm, app, bàn phím.
describe.skipIf(process.platform === "win32")("Khôi phục cả chuỗi trên thư mục tạm (180, AC-2, AC-3, AC-4, AC-8)", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const f of cleanups.splice(0).reverse()) f();
  });

  it("phần để rõ của gói không có giá trị nhạy cảm nào (AC-4)", async () => {
    const base = fs.mkdtempSync(path.join(tmpdir(), "bt-goi-"));
    cleanups.push(() => fs.rmSync(base, { recursive: true, force: true }));
    const { packageDir } = await makeMovePackage(base, SECRET_CONTEXT);
    const files = tree(packageDir);
    expect(files.length).toBeGreaterThan(40);
    for (const file of files) {
      const bytes = fs.readFileSync(path.join(packageDir, file));
      expect([file, PLANTED.filter((planted) => bytes.includes(planted) || file.includes(planted))]).toEqual([file, []]);
    }
  });

  it("pnpm build lỗi → chạy lại → app chạy với dữ liệu, key và cổng cũ → gỡ", { timeout: 60_000 }, async () => {
    const mac = await makeMac(cleanups);
    const dataDir = path.join(mac.home, ".local", "share", "gh-issue-translator");
    const pkg = await makeMovePackage(mac.home, SECRET_CONTEXT, { port: mac.port });
    mac.write(path.join(pkg.sourceDir, "scripts", "service", "launcher.mjs"), mac.launcher);
    const brokenPnpm = path.join(mac.base, "pnpm-hong.cjs");
    mac.write(brokenPnpm, 'process.exit(process.argv[2] === "build" ? 1 : 0)');

    let asked = 0;
    const lines: string[] = [];
    const restore = async (pnpm: string) => {
      lines.length = 0;
      mac.time.offsetMs += 60_000;
      const installer = new InstallService({ ...mac.deps, packages: new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: pnpm, platform: "darwin" }) });
      return new RestoreService({
        reader: new NodeMovePackageReader(fastKey),
        target: new NodeRestoreTarget(),
        host: { findExecutable: () => "/Users/an/.local/bin/claude", ghLoggedIn: async () => true, hostName: () => "mac-mini.local" },
        prompt: { ask: async () => (asked++, { kind: "text", text: PASSPHRASE }) },
        scheduler: mac.deps.scheduler,
        files: mac.deps.files,
        dirLock: new NodeDirLock(mac.clock),
        install: (request, environment) => installer.execute(request, environment),
        start: (root) => mac.start.execute(root),
        out: (line) => void lines.push(line),
      }).execute({
        platform: "darwin",
        env: { npm_execpath: pnpm, PATH: "/usr/bin:/bin", GH_HOST: "cua-phien.example", HTTPS_PROXY: "http://proxy" },
        homedir: mac.home,
        sourceDir: pkg.sourceDir,
        nodePath: mac.node,
        user: "an",
        realpath: (file) => fs.realpathSync(file),
      });
    };

    expect([await restore(brokenPnpm), lines.filter((l) => l.includes("FAIL"))]).toEqual([1, ["[service] FAIL install step=pnpm_build exit=1", "[restore] FAIL step=install"]]);
    expect(await mac.status()).toContain("task=missing");

    expect([await restore(mac.pnpm), lines.filter((l) => l.includes("FAIL"))]).toEqual([0, []]);
    expect(asked).toBe(1);
    expect(await mac.status()).toContain(`task=running app=up`);
    expect(lines).toEqual(expect.arrayContaining([`[restore] url=http://localhost:${mac.port}`, `[restore] logs_old=${path.join(dataDir, "logs-old", PACKAGE_NAME)}`]));

    // App nhận đúng dataDir và biến mang sang; GH_HOST không còn (đã vào config.json).
    const service = JSON.parse(fs.readFileSync(path.join(mac.root, "service.json"), "utf8")) as { port: number; env: Record<string, string> };
    expect(service).toMatchObject({ port: mac.port, env: { APP_DATA_DIR: dataDir, TZ: "Asia/Ho_Chi_Minh", HTTPS_PROXY: "http://proxy" } });
    expect(Object.keys(service.env).sort()).toEqual(["APP_DATA_DIR", "HTTPS_PROXY", "PATH", "TZ"]);
    expect(JSON.parse(fs.readFileSync(path.join(dataDir, "config.json"), "utf8"))).toMatchObject({ ghHost: OLD_HOST });
    const release = fs.readFileSync(path.join(mac.root, "current.txt"), "utf8").trim();
    const claude = path.join(mac.root, "releases", release, "config", "claude-cli.local.json");
    expect(JSON.parse(fs.readFileSync(claude, "utf8"))).toMatchObject({ command: "/Users/an/.local/bin/claude" });
    expect(fs.statSync(claude).mode & 0o077).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(mac.root, "releases", release, "build-info.json"), "utf8"))).toMatchObject({ commit: "abc1234" });
    expect(tree(pkg.sourceDir).some((f) => f.includes("claude-cli.local"))).toBe(false);
    expect(tree(path.join(mac.root, "releases", release)).some((f) => f.endsWith(".sealed") || f.endsWith("manifest.json"))).toBe(false);

    // DB y nguyên, mở được bằng app thật; key đã lưu mở được bằng khoá chủ đã khôi phục.
    expect(sha256(path.join(dataDir, "app.db"))).toBe(pkg.dbSha);
    const db = openAppStorage({ path: path.join(dataDir, "app.db") });
    try {
      const cipher = new AesGcmSecretCipher(new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock));
      expect(cipher.open(new SqliteSettingStore(db).get("thu.key")!, SECRET_CONTEXT)).toEqual({ ok: true, plain: AI_KEY });
      expect(new SqliteSettingStore(db).get("thu.project")).toBe("Dự án Bí Mật");
    } finally {
      db.close();
    }
    // Log cũ nằm riêng, thư mục log của app chưa có file nào từ gói.
    expect(fs.existsSync(path.join(dataDir, "logs"))).toBe(false);
    expect(fs.readFileSync(path.join(dataDir, "logs-old", PACKAGE_NAME, "app", "app.log"), "utf8")).toContain("dòng log app");

    const pid = mac.jobPid()!;
    expect((await new UninstallService(mac.deps).execute(mac.root)).exitCode).toBe(0);
    expect(await survivors([pid])).toEqual([]);
    expect(sha256(path.join(dataDir, "app.db"))).not.toBe("");
  });

  it.each([
    ["SIGINT", "thư mục tạm", 'const staging = target.createStaging(base + "/data"); writeFileSync(staging + "/app.db", "ban ro");'],
    ["SIGHUP", "thư mục tạm", 'const staging = target.createStaging(base + "/data"); writeFileSync(staging + "/app.db", "ban ro");'],
    ["SIGINT", "cấu hình Claude CLI", 'target.guardPlaintext(base + "/c.json"); writeFileSync(base + "/c.json", "ban ro");'],
  ] as const)("%s khi %s đang có bản rõ: xoá rồi mới thoát (AC-5, AC-8)", { timeout: 20_000 }, async (signal, _what, prepare) => {
    const base = fs.mkdtempSync(path.join(tmpdir(), "bt-tin-hieu-"));
    cleanups.push(() => fs.rmSync(base, { recursive: true, force: true }));
    const module = path.join(path.dirname(fileURLToPath(import.meta.url)), "infrastructure", "node-restore-target.ts");
    const code = `
      const { NodeRestoreTarget } = await import(${JSON.stringify(module)});
      const { writeFileSync } = await import("node:fs");
      const base = ${JSON.stringify(base)};
      const target = new NodeRestoreTarget();
      ${prepare}
      console.log("san-sang");
      setInterval(() => {}, 1000);`;
    const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "--import", "tsx", "--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "inherit"] });
    cleanups.push(() => child.kill("SIGKILL"));
    await new Promise((resolve) => child.stdout.once("data", resolve));
    expect(tree(base)).toHaveLength(1);
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill(signal);
    expect(await exited).toBe(130);
    expect(fs.readdirSync(base)).toEqual([]);
  });
});
