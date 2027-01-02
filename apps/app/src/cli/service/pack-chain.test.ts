import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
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
import type { MovePackageBuilder } from "./move-package-builder.port.ts";
import { RestoreService } from "./restore-service.ts";
import { makeMac } from "./testing/fake-mac.ts";
import { AI_KEY, fastKey, OLD_HOST, PASSPHRASE, PLANTED, tree } from "./testing/move-package-fixture.ts";
import { makeOldMachine, OLD_RELEASE, RELEASE_TOKENS, REPO } from "./testing/old-machine.ts";

// Khứ hồi (183 bước 4): `pack` thật trên máy cũ giả, dán đúng lệnh đã in, rồi `restore` của 180 chạy tới khi app lên.
/** Loại bí mật khai ở test, không ở fixture dùng chung: L16 (`architecture.test.ts`). */
const SECRET_CONTEXT: SealContext = { kind: { namespace: "ai", field: "token" }, subject: "app" };
const SECRETS = [...PLANTED, ...RELEASE_TOKENS, PASSPHRASE, "mat-khau-proxy"];

/** File mã nguồn phải y hệt file cùng chỗ trong repo (không có thì là đồ gài lọt vào); mọi file khác không được chứa giá trị gài. */
function leaks(dir: string): string[] {
  return tree(dir).flatMap((file) => {
    const bytes = fs.readFileSync(path.join(dir, file));
    const source = /(?:^|\/)source\/(.*)$/.exec(file);
    if (!source) return SECRETS.filter((secret) => bytes.includes(secret)).map((secret) => `${file}: ${secret}`);
    const original = path.join(REPO, source[1]!);
    return fs.existsSync(original) && fs.readFileSync(original).equals(bytes) ? [] : [file];
  });
}

/** Thay `publish` của builder thật. */
const withPublish = (b: MovePackageBuilder, publish: MovePackageBuilder["publish"]): MovePackageBuilder => ({
  listSource: b.listSource.bind(b),
  removeLeftovers: b.removeLeftovers.bind(b),
  copySource: b.copySource.bind(b),
  seal: b.seal.bind(b),
  publish,
});

describe.skipIf(process.platform === "win32")("pack rồi restore trên thư mục tạm (183, AC-1, AC-1b, AC-4, AC-6)", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    for (const f of cleanups.splice(0).reverse()) f();
  });

  it("app đang ghi DB → pack → dán lệnh đã in → restore → app chạy với đủ dữ liệu", { timeout: 120_000 }, async () => {
    const mac = await makeMac(cleanups);
    const old = await makeOldMachine(mac.base, SECRET_CONTEXT, cleanups, mac.port);
    // Lúc sắp nén là lúc phần dở nhiều nhất: bị tắt ngang ở đây thì đĩa còn đúng những gì quét được.
    let leftOnDisk: string[] = ["chưa quét"];
    const { exitCode, lines } = await old.pack((b) => withPublish(b, (dir, downloads, checkpoint) => ((leftOnDisk = leaks(path.dirname(dir))), b.publish(dir, downloads, checkpoint))));
    expect([exitCode, lines.filter((l) => /WARN|FAIL/.test(l))]).toEqual([0, []]);
    expect(old.scheduler.state).toBe("disabled");
    expect(leftOnDisk).toEqual([]);
    expect(fs.existsSync(path.join(old.root, "pack-tmp"))).toBe(false);
    for (const secret of SECRETS) expect(lines.join("\n")).not.toContain(secret);

    // Máy cũ còn nguyên dữ liệu.
    expect(tree(old.dataDir)).toEqual(expect.arrayContaining(["app.db", "config.json", "logs/app.log", "secrets/ai-master.key"]));

    // Mang sang Mac và dán đúng dòng đã in. pnpm giả nên `service restore` chạy ở dưới, trong process này.
    const [file] = fs.readdirSync(old.downloads);
    expect(lines).toContain(`[pack] file=${path.join(old.downloads, file!)}`);
    const name = file!.replace(/\.tar\.gz$/, "");
    fs.copyFileSync(path.join(old.downloads, file!), path.join(mac.home, "Downloads", file!));
    const bin = path.join(mac.base, "bin-mac");
    mac.write(path.join(bin, "uname"), "#!/bin/sh\necho Darwin\n", 0o755);
    for (const tool of ["pnpm", "gh", "claude"]) mac.write(path.join(bin, tool), `#!/bin/sh\necho "${tool} $*"\n`, 0o755);
    const command = lines.filter((l) => l.startsWith("cd ~/Downloads && "));
    expect(command).toHaveLength(1);
    const env = { ...process.env, HOME: mac.home, PATH: `${bin}:${path.dirname(process.execPath)}:${process.env["PATH"]}` };
    const pasted = execFileSync("sh", ["-c", command[0]!], { env, encoding: "utf8" });
    expect(pasted).toContain(`${file}: OK`);
    expect(pasted.trim().split("\n").slice(-2)).toEqual(["pnpm install --frozen-lockfile", "pnpm -s service restore"]);

    const packageDir = path.join(mac.home, name);
    expect(leaks(packageDir)).toEqual([]);
    const plain = tree(packageDir);
    expect(plain.filter((f) => /\.local\.|\/\.|node_modules|dist\/|^source\/build-info\.json/.test(f))).toEqual([]);
    expect(plain.filter((f) => f.startsWith("data/")).sort()).toEqual(
      ["ai-master.key", "app-log.app.log", "app.db", "check", "claude-cli.json", "claude-settings.json", "config.json", "origin.json", "service-log.service.log", "service.json"].map((p) => `data/${p}.sealed`),
    );

    const dataDir = path.join(mac.home, ".local", "share", "gh-issue-translator");
    const restored: string[] = [];
    const installer = new InstallService({ ...mac.deps, packages: new PnpmPackageManager({ nodePath: process.execPath, pnpmPath: mac.pnpm, platform: "darwin" }) });
    const code = await new RestoreService({
      reader: new NodeMovePackageReader(fastKey),
      target: new NodeRestoreTarget(),
      host: { findExecutable: () => "/Users/an/.local/bin/claude", ghLoggedIn: async () => true, hostName: () => "mac-mini.local" },
      prompt: { ask: async () => ({ kind: "text", text: PASSPHRASE.normalize("NFD") }) },
      scheduler: mac.deps.scheduler,
      files: mac.deps.files,
      dirLock: new NodeDirLock(mac.clock),
      install: (request, environment) => installer.execute(request, environment),
      start: (root) => mac.start.execute(root),
      out: (line) => void restored.push(line),
    }).execute({ platform: "darwin", env: { npm_execpath: mac.pnpm, PATH: "/usr/bin:/bin" }, homedir: mac.home, sourceDir: path.join(packageDir, "source"), nodePath: mac.node, user: "an", realpath: (f) => fs.realpathSync(f) });
    expect([code, restored.filter((l) => l.includes("FAIL"))]).toEqual([0, []]);
    expect(await mac.status()).toContain("task=running app=up");
    expect(restored).toEqual(expect.arrayContaining(["[restore] WARN env_needed name=HTTPS_PROXY", "[restore] WARN lan_hosts_check"]));

    expect(JSON.parse(fs.readFileSync(path.join(dataDir, "config.json"), "utf8"))).toMatchObject({ ghHost: OLD_HOST });
    expect(fs.readFileSync(path.join(dataDir, "logs-old", name, "service", "service.log"), "utf8")).toContain("dòng log cài");
    const db = openAppStorage({ path: path.join(dataDir, "app.db") });
    try {
      // Mọi hàng app đã báo ghi xong đều sang tới nơi, dù app bị dừng cứng khi WAL chưa gộp.
      expect(old.written.last).toBeGreaterThan(0);
      expect((db.raw.prepare("SELECT max(n) n FROM viec_thu").get() as { n: number }).n).toBeGreaterThanOrEqual(old.written.last);
      const cipher = new AesGcmSecretCipher(new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock));
      expect(cipher.open(new SqliteSettingStore(db).get("thu.key")!, SECRET_CONTEXT)).toEqual({ ok: true, plain: AI_KEY });
    } finally {
      db.close();
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, "manifest.json"), "utf8")) as object;
    expect(manifest).toMatchObject({ appVersion: OLD_RELEASE, commit: "abc1234" });
  });

  it("không nén được: app chạy lại, không còn phần dở, không có file gói; pack lại thì được (AC-5)", { timeout: 60_000 }, async () => {
    const mac = await makeMac(cleanups);
    const old = await makeOldMachine(mac.base, SECRET_CONTEXT, cleanups, mac.port);
    const broken = await old.pack((b) =>
      withPublish(b, async () => {
        throw Object.assign(new Error("đầy"), { code: "ENOSPC" });
      }),
    );
    expect([broken.exitCode, broken.lines.at(-1)]).toEqual([1, "[pack] FAIL step=archive reason=ENOSPC restart=ok"]);
    expect([old.restarts.count, old.scheduler.state]).toEqual([1, "running"]);
    expect(fs.existsSync(path.join(old.root, "pack-tmp"))).toBe(false);
    expect(tree(old.downloads)).toEqual([]);
    expect((await old.pack()).exitCode).toBe(0);
    expect(tree(old.downloads)).toHaveLength(1);
  });
});
