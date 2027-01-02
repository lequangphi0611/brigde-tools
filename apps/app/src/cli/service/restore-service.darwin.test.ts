import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SealContext } from "../../shared/ports/secret-cipher.port.ts";
import { serializeServiceConfig } from "./domain/service-config.ts";
import { NodeMovePackageReader } from "./infrastructure/move-package/node-move-package-reader.ts";
import { sealedPartFile } from "./infrastructure/move-package/move-package-writer.ts";
import { NodeDirLock } from "./infrastructure/node-dir-lock.ts";
import { NodeInstallFiles } from "./infrastructure/node-install-files.ts";
import { NodeRestoreTarget } from "./infrastructure/node-restore-target.ts";
import type { InstallEnvironment, InstallRequest } from "./install-service.ts";
import type { PassphraseAnswer } from "./passphrase-prompt.port.ts";
import { RestoreService } from "./restore-service.ts";
import type { ServiceResult } from "./service-result.ts";
import { FakeTaskScheduler } from "./testing/fakes.ts";
import { fastKey, makeMovePackage, OLD_HOST, PACKAGE_NAME, PASSPHRASE, PLANTED, sha256, tree, type OldMachineOptions } from "./testing/move-package-fixture.ts";

/** Loại bí mật khai ở test, không ở fixture dùng chung: L16 (`architecture.test.ts`). */
const SECRET_CONTEXT: SealContext = { kind: { namespace: "ai", field: "token" }, subject: "app" };
const clock = { now: () => new Date("2027-01-03T00:00:00.000Z") };
const text = (t: string): PassphraseAnswer => ({ kind: "text", text: t });
const OK: ServiceResult = { lines: ["[service] OK"], exitCode: 0 };

let base: string;
beforeEach(() => void (base = fs.mkdtempSync(path.join(tmpdir(), "bt khôi phục "))));
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

/** Gói thật, file thật; giả: bàn phím, launchd, và lệnh install/start (chuỗi thật ở `restore-chain.darwin.test.ts`). */
async function setup(options: OldMachineOptions = {}) {
  const pkg = await makeMovePackage(base, SECRET_CONTEXT, options);
  const home = path.join(base, "home");
  const share = path.join(home, ".local", "share");
  const dataDir = path.join(share, "gh-issue-translator");
  const root = path.join(home, "bridge-tools");
  const claudeConfig = path.join(pkg.sourceDir, "config", "claude-cli.local.json");
  const s = {
    ...pkg,
    home,
    share,
    dataDir,
    root,
    claudeConfig,
    scheduler: new FakeTaskScheduler(),
    files: new NodeInstallFiles(),
    target: new NodeRestoreTarget(),
    answers: [text(PASSPHRASE)] as PassphraseAnswer[],
    asked: 0,
    lines: [] as string[],
    installs: [] as Array<{ request: InstallRequest; env: InstallEnvironment["env"]; claudeConfig: string | null; mode: number | null }>,
    starts: 0,
    installResult: OK,
    startResult: OK,
    claude: "/Users/an/.local/bin/claude" as string | null,
    gh: true,
    ghHosts: [] as string[],
    hostName: "Mac-Mini.local",
    env: { PATH: "/usr/bin:/bin", GH_HOST: "cua-phien.example", npm_execpath: "/x/pnpm.cjs" } as Record<string, string | undefined>,
  };
  const run = async (platform = "darwin") => {
    s.lines.length = 0;
    const service = new RestoreService({
      reader: new NodeMovePackageReader(fastKey),
      target: s.target,
      host: {
        findExecutable: () => s.claude,
        ghLoggedIn: async (host) => (s.ghHosts.push(host), s.gh),
        hostName: () => s.hostName,
      },
      prompt: { ask: async () => (s.asked++, s.answers.length > 1 ? s.answers.shift()! : s.answers[0]!) },
      scheduler: s.scheduler,
      files: s.files,
      dirLock: new NodeDirLock(clock),
      install: async (request, environment) => {
        const has = fs.existsSync(claudeConfig);
        s.installs.push({ request, env: environment.env, claudeConfig: has ? fs.readFileSync(claudeConfig, "utf8") : null, mode: has ? fs.statSync(claudeConfig).mode & 0o777 : null });
        const result = s.installResult;
        // Như InstallService thật: service.json có biến mang sang và biến CA/proxy của phiên.
        const env = Object.fromEntries(Object.entries({ ...request.extraEnv, ...environment.env }).filter(([k, v]) => v && (k in (request.extraEnv ?? {}) || /PROXY|CA_CERTS|APP_DATA_DIR/.test(k)))) as Record<string, string>;
        if (result.exitCode === 0) writeService(env);
        return result;
      },
      start: async () => (s.starts++, s.startResult),
      out: (line) => void s.lines.push(line),
    });
    return service.execute({ platform, env: s.env, homedir: home, sourceDir: pkg.sourceDir, nodePath: "/usr/bin/node", user: "an" });
  };
  const writeService = (env: Record<string, string>) =>
    s.files.writeText(path.join(root, "service.json"), serializeServiceConfig({ port: 4317, nodePath: "/n", taskName: "Bridge Tools", env, installedAt: "2027-01-03T00:00:00.000Z" }));
  /** Như sau khi `install` đã đăng ký tác vụ cho đúng dữ liệu này. */
  const markInstalled = (appDataDir = dataDir) => {
    s.scheduler.state = "ready";
    writeService({ APP_DATA_DIR: appDataDir });
    s.files.writeText(path.join(root, "current.txt"), "20270103-000000");
  };
  const state = () => JSON.parse(fs.readFileSync(path.join(dataDir, "restore.json"), "utf8")) as Record<string, unknown>;
  /** Không dữ liệu, không thư mục tạm, không bản rõ nào ngoài máy cũ. */
  const expectNothingLeft = () => {
    expect(tree(share)).toEqual([]);
    expect(fs.existsSync(share) ? fs.readdirSync(share) : []).toEqual([]);
    expect(fs.existsSync(claudeConfig)).toBe(false);
    expect(s.installs).toEqual([]);
  };
  return Object.assign(s, { run, markInstalled, state, expectNothingLeft });
}

describe.skipIf(process.platform === "win32")("RestoreService: khôi phục trọn vẹn (180, AC-2, AC-3, AC-9)", () => {
  it("dữ liệu vào đúng chỗ, đúng quyền; cấu hình viết lại; cài với cổng cũ", async () => {
    const s = await setup();
    expect([await s.run(), s.lines.at(-1)]).toEqual([0, expect.stringContaining(s.packageDir)]);
    const logs = `logs-old/${PACKAGE_NAME}`;
    expect(tree(s.dataDir)).toEqual(["app.db", "claude-settings.json", "config.json", `${logs}/app/app.1.log`, `${logs}/app/app.log`, `${logs}/service/service.log`, "restore.json", "secrets/ai-master.key"]);
    expect(sha256(path.join(s.dataDir, "app.db"))).toBe(s.dbSha);
    for (const file of tree(s.dataDir)) expect([file, fs.statSync(path.join(s.dataDir, file)).mode & 0o777]).toEqual([file, 0o600]);
    for (const dir of ["", "secrets", "logs-old", `${logs}/app`]) expect(fs.statSync(path.join(s.dataDir, dir)).mode & 0o777).toBe(0o700);
    expect(fs.readdirSync(s.share)).toEqual(["gh-issue-translator"]);
    expect(JSON.parse(fs.readFileSync(path.join(s.dataDir, "config.json"), "utf8"))).toEqual({ ghHost: OLD_HOST, pollIntervalMin: 7, lan: { enabled: true, hosts: ["MAY-CU"] } });

    expect(s.installs).toHaveLength(1);
    const { request, env, claudeConfig, mode } = s.installs[0]!;
    expect(request).toEqual({ port: 4317, commit: "abc1234", extraEnv: { TZ: "Asia/Ho_Chi_Minh" } });
    expect(env["GH_HOST"]).toBeUndefined();
    expect(JSON.parse(claudeConfig!)).toEqual({ command: s.claude, args: ["--model", "sonnet", "--settings", path.join(s.dataDir, "claude-settings.json")], env: { ANTHROPIC_AUTH_TOKEN: "token-claude-gai-san" } });
    expect(mode).toBe(0o600);
    // Xong thì không còn cấu hình Claude CLI ở mã nguồn, restore.json không còn token.
    expect(fs.existsSync(s.claudeConfig)).toBe(false);
    expect(s.state()).toEqual({ format: 1, packageId: s.manifest.packageId, name: PACKAGE_NAME, port: 4317, done: true });
  });

  it("in địa chỉ, chỗ log cũ, việc phải làm tay (AC-10)", async () => {
    const s = await setup();
    s.gh = false;
    await s.run();
    expect(s.lines).toEqual(
      expect.arrayContaining([
        "[restore] OK port=4317",
        "[restore] url=http://localhost:4317",
        `[restore] logs_old=${path.join(s.dataDir, "logs-old", PACKAGE_NAME)}`,
        "[restore] WARN env_dropped name=NODE_EXTRA_CA_CERTS",
        "[restore] WARN env_needed name=NODE_EXTRA_CA_CERTS",
        "[restore] WARN env_needed name=HTTPS_PROXY",
        "[restore] WARN gh_not_logged_in",
        "[restore] WARN lan_hosts_check",
      ]),
    );
    expect(s.ghHosts).toEqual([OLD_HOST]);
    expect(s.lines.some((l) => l.includes(`gh auth login --hostname ${OLD_HOST}`))).toBe(true);
    expect(s.lines.some((l) => l.includes("mac-mini.local"))).toBe(true);
  });

  it("máy đã đủ mọi thứ: không cảnh báo nào", async () => {
    const s = await setup({ env: { HTTPS_PROXY: "http://proxy" }, config: { ghHost: OLD_HOST, lan: { enabled: true, hosts: ["mac-mini.local"] } } });
    s.env["NODE_EXTRA_CA_CERTS"] = "/Users/an/ca.pem";
    expect(await s.run()).toBe(0);
    expect(s.lines.filter((l) => l.includes("WARN"))).toEqual([]);
  });

  it("không có claude: không ghi cấu hình, chỉ chỗ thêm sau", async () => {
    const s = await setup();
    s.claude = null;
    expect(await s.run()).toBe(0);
    expect(s.installs[0]!.claudeConfig).toBeNull();
    expect(s.lines).toContain("[restore] WARN claude_missing");
    expect(s.lines.some((l) => l.includes("claude-cli.local.json"))).toBe(true);
  });

  it("máy cũ chưa có khoá chủ và không dùng Claude CLI: vẫn khôi phục được", async () => {
    const s = await setup({ omit: ["ai-master.key", "claude-cli.json", "claude-settings.json", "app-log.app.log", "app-log.app.1.log", "service-log.service.log"], origin: { masterKeyId: null } });
    expect(await s.run()).toBe(0);
    expect(tree(s.dataDir)).toEqual(["app.db", "config.json", "restore.json"]);
    expect(s.lines.some((l) => l.includes("claude") || l.includes("logs_old"))).toBe(false);
  });

  it("không dòng nào in ra có mật khẩu, token hay nội dung dữ liệu", async () => {
    const s = await setup();
    s.answers = [text("sai-mat-khau"), text(PASSPHRASE)];
    s.gh = false;
    await s.run();
    const all = s.lines.join("\n");
    for (const secret of [PASSPHRASE, "sai-mat-khau", ...PLANTED.filter((p) => p !== OLD_HOST && p !== "C:\\Users\\an")]) expect(all).not.toContain(secret);
    for (const line of s.lines.filter((l) => /FAIL|WARN/.test(l))) expect(line).not.toMatch(/\/|example/);
  });
});

describe.skipIf(process.platform === "win32")("RestoreService: mật khẩu sai, gói hỏng (180, AC-5, AC-6b)", () => {
  it("sai 3 lần: passphrase_invalid, không để lại gì", async () => {
    const s = await setup();
    s.answers = [text("sai")];
    expect(await s.run()).toBe(2);
    expect(s.lines.slice(0, 3)).toEqual(["[restore] WARN passphrase_wrong left=2", "[restore] WARN passphrase_wrong left=1", "[restore] FAIL passphrase_invalid"]);
    expect(s.asked).toBe(3);
    s.expectNothingLeft();
  });

  it("sai rồi đúng: đi tiếp", async () => {
    const s = await setup();
    s.answers = [text("sai"), text("vẫn sai"), text(PASSPHRASE)];
    expect(await s.run()).toBe(0);
  });

  it.each<[PassphraseAnswer["kind"], string]>([
    ["no_terminal", "[restore] FAIL no_terminal"],
    ["cancelled", "[restore] CANCEL"],
  ])("%s: dừng, không để lại gì", async (kind, line) => {
    const s = await setup();
    s.answers = [{ kind } as PassphraseAnswer];
    expect([await s.run(), s.lines]).toEqual([2, [line]]);
    s.expectNothingLeft();
  });

  it.each(["app.db", "ai-master.key", "service-log.service.log", "config.json", "origin.json", "claude-cli.json"])("phần %s bị sửa: package_corrupt, không để lại gì", async (part) => {
    const s = await setup();
    const file = sealedPartFile(s.packageDir, part);
    const bytes = fs.readFileSync(file);
    bytes[bytes.length - 20]! ^= 1;
    fs.writeFileSync(file, bytes);
    expect([await s.run(), s.lines.includes("[restore] FAIL package_corrupt")]).toEqual([2, true]);
    s.expectNothingLeft();
  });

  it("bản kê bị sửa hay phần bị cắt cụt: biết trước khi hỏi mật khẩu nếu sai dạng hoặc sai cỡ", async () => {
    const s = await setup();
    fs.truncateSync(sealedPartFile(s.packageDir, "app.db"), 100);
    expect([await s.run(), s.asked]).toEqual([2, 0]);
    s.expectNothingLeft();
  });

  it.each<[string, OldMachineOptions]>([
    ["DB hỏng", { tamper: (old) => fs.writeFileSync(path.join(old, "app.db"), "không phải SQLite ".repeat(100)) }],
    [
      "DB mới hơn mã nguồn",
      {
        tamper: (old) => {
          const db = new DatabaseSync(path.join(old, "app.db"));
          db.exec("PRAGMA user_version = 9999");
          db.close();
        },
      },
    ],
    ["khoá chủ khác khoá lúc đóng gói", { origin: { masterKeyId: "00000000" } }],
    ["thiếu khoá chủ mà bản ghi nói có", { omit: ["ai-master.key"] }],
  ])("%s: package_corrupt, không để lại gì", async (_n, options) => {
    const s = await setup(options);
    expect([await s.run(), s.lines.includes("[restore] FAIL package_corrupt")]).toEqual([2, true]);
    s.expectNothingLeft();
  });

  it.each<[string, OldMachineOptions]>([
    ["(root)", { config: "{ hỏng" }],
    ["pollIntervalMin", { config: { pollIntervalMin: 0 } }],
    ["ghHost", { config: {}, env: {} }],
    ["ghHost", { env: { GH_HOST: "https://ghes" } }],
    ["port", { port: 80 }],
  ])("cấu hình app không nhận (%s): config_invalid, không để lại gì", async (field, options) => {
    const s = await setup(options);
    expect([await s.run(), s.lines.at(-1)]).toEqual([2, `[restore] FAIL config_invalid field=${field}`]);
    s.expectNothingLeft();
  });

  it("không phải gói, không phải macOS, hoặc đang có lần chạy khác: dừng, không hỏi mật khẩu", async () => {
    const s = await setup();
    expect([await s.run("linux"), s.lines]).toEqual([2, ["[restore] FAIL unsupported_platform"]]);
    expect([await s.run("win32"), s.lines]).toEqual([2, ["[restore] FAIL unsupported_platform"]]);
    const held = new NodeDirLock(clock).acquire(s.packageDir, "restore.lock");
    expect([await s.run(), s.lines]).toEqual([2, ["[restore] FAIL busy"]]);
    if (held !== "busy") held.release();
    fs.rmSync(path.join(s.packageDir, "manifest.json"));
    expect([await s.run(), s.lines]).toEqual([2, ["[restore] FAIL not_in_package"]]);
    expect(s.asked).toBe(0);
    s.expectNothingLeft();
  });
});

describe.skipIf(process.platform === "win32")("RestoreService: không ghi đè (180, AC-7, AC-7b)", () => {
  it("dataDir có dữ liệu khác: data_exists, không đụng gì, không hỏi mật khẩu", async () => {
    const s = await setup();
    s.files.writeText(path.join(s.dataDir, "app.db"), "dữ liệu khác");
    expect(await s.run()).toBe(2);
    expect(s.lines[0]).toBe("[restore] FAIL data_exists");
    expect(s.lines.at(-1)).toContain(`mv '${s.dataDir}' '${s.dataDir}.cu'`);
    expect([s.asked, tree(s.dataDir), fs.readFileSync(path.join(s.dataDir, "app.db"), "utf8")]).toEqual([0, ["app.db"], "dữ liệu khác"]);
  });

  it("dữ liệu khôi phục từ gói khác, hoặc restore.json hỏng, cũng là dữ liệu khác", async () => {
    const s = await setup();
    for (const content of [JSON.stringify({ format: 1, packageId: "khac", name: "x", port: 1, done: true }), "{"]) {
      s.files.writeText(path.join(s.dataDir, "restore.json"), content);
      expect([await s.run(), s.lines[0]]).toEqual([2, "[restore] FAIL data_exists"]);
    }
  });

  it("dataDir rỗng coi là chưa có dữ liệu", async () => {
    const s = await setup();
    fs.mkdirSync(s.dataDir, { recursive: true });
    expect(await s.run()).toBe(0);
    expect(sha256(path.join(s.dataDir, "app.db"))).toBe(s.dbSha);
  });

  it("APP_DATA_DIR có dấu / cuối, thư mục đã có hay chưa: khôi phục đúng chỗ, không để lại thư mục tạm", async () => {
    const s = await setup();
    for (const exists of [true, false]) {
      const dir = path.join(base, `du-lieu-${exists}`);
      if (exists) fs.mkdirSync(dir);
      s.env["APP_DATA_DIR"] = `${dir}/`;
      expect(await s.run()).toBe(0);
      expect(sha256(path.join(dir, "app.db"))).toBe(s.dbSha);
      expect(s.installs.at(-1)!.env["APP_DATA_DIR"]).toBe(dir);
      expect(fs.readdirSync(base).concat(fs.readdirSync(dir)).filter((n) => n.includes("restoring"))).toEqual([]);
    }
  });

  it("dataDir là symlink: tới thư mục rỗng thì khôi phục vào đó, chạy lại vẫn nhận ra; symlink hỏng thì data_exists", async () => {
    const s = await setup();
    const real = path.join(base, "o-ngoai");
    fs.mkdirSync(real);
    fs.mkdirSync(s.share, { recursive: true });
    fs.symlinkSync(real, s.dataDir);
    expect(await s.run()).toBe(0);
    expect([sha256(path.join(real, "app.db")), fs.lstatSync(s.dataDir).isSymbolicLink()]).toEqual([s.dbSha, true]);
    expect([await s.run(), s.lines[0]]).toEqual([0, "[restore] OK already_restored"]);
    fs.rmSync(s.dataDir);
    fs.symlinkSync(path.join(base, "khong-co"), s.dataDir);
    expect([await s.run(), s.lines[0], s.asked]).toEqual([2, "[restore] FAIL data_exists", 1]);
  });

  it("đã có bản cài khác: already_installed kèm lệnh gỡ; có cả dữ liệu thì in cả hai", async () => {
    const s = await setup();
    s.markInstalled("/noi/khac");
    expect([await s.run(), s.lines]).toEqual([2, ["[restore] FAIL already_installed", expect.stringContaining("--dir")]]);
    s.files.writeText(path.join(s.root, "bridge-tools"), "");
    expect([await s.run(), s.lines]).toEqual([2, ["[restore] FAIL already_installed", expect.stringContaining(`'${path.join(s.root, "bridge-tools")}' uninstall`)]]);
    s.files.writeText(path.join(s.dataDir, "app.db"), "cũ");
    expect(await s.run()).toBe(2);
    expect(s.lines[0]).toBe("[restore] FAIL data_exists");
    expect(s.lines.filter((l) => l.includes("uninstall") || l.includes(": mv "))).toHaveLength(2);
    expect(s.asked).toBe(0);
  });

  it("dữ liệu xuất hiện giữa lúc đang mở gói: đổi tên bị từ chối, dữ liệu đó còn nguyên", async () => {
    const s = await setup();
    const real = s.target.commit.bind(s.target);
    s.target.commit = (staging, dataDir) => {
      s.files.writeText(path.join(dataDir, "app.db"), "chen ngang");
      real(staging, dataDir);
    };
    expect([await s.run(), s.lines.at(-1)]).toEqual([1, "[restore] FAIL step=commit code=ENOTEMPTY"]);
    expect(fs.readFileSync(path.join(s.dataDir, "app.db"), "utf8")).toBe("chen ngang");
    expect(fs.readdirSync(s.share)).toEqual(["gh-issue-translator"]);
  });

  it("chưa đăng nhập màn hình Mac, hoặc launchctl hỏng: dừng trước khi hỏi mật khẩu", async () => {
    const s = await setup();
    let blocked = "no_gui_session";
    Object.assign(s.scheduler, { preflight: async () => blocked });
    expect([await s.run(), s.lines[0]]).toEqual([2, "[restore] FAIL no_gui_session"]);
    blocked = "launchctl_timeout";
    expect([await s.run(), s.lines]).toEqual([1, ["[restore] FAIL step=preflight code=launchctl_timeout"]]);
    expect(s.asked).toBe(0);
    s.expectNothingLeft();
  });
});

describe.skipIf(process.platform === "win32")("RestoreService: hỏng giữa chừng thì chạy lại được (180, AC-8)", () => {
  it("bị tắt ngang lúc đang mở gói: lần sau xoá phần dở rồi làm lại từ đầu", async () => {
    const s = await setup();
    const leftover = s.target.createStaging(s.dataDir);
    s.files.writeText(path.join(leftover, "app.db"), "bản rõ dở");
    expect(await s.run()).toBe(0);
    expect(fs.existsSync(leftover)).toBe(false);
  });

  it("ổ đầy lúc mở gói: step=unseal, không để lại gì", async () => {
    const s = await setup();
    s.target.ensurePrivateDir = () => {
      throw Object.assign(new Error("/duong/dan ENOSPC"), { code: "ENOSPC" });
    };
    expect([await s.run(), s.lines.at(-1)]).toEqual([1, "[restore] FAIL step=unseal code=ENOSPC"]);
    s.expectNothingLeft();
  });

  it("install lỗi: giữ dữ liệu; chạy lại không hỏi mật khẩu, không ghi đè dữ liệu, viết lại cấu hình Claude CLI", async () => {
    const s = await setup();
    s.claude = null;
    s.installResult = { lines: ["[service] FAIL install step=pnpm_build exit=1"], exitCode: 1 };
    expect(await s.run()).toBe(1);
    expect(s.lines).toEqual(expect.arrayContaining(["[service] FAIL install step=pnpm_build exit=1", "[restore] FAIL step=install"]));
    expect(s.state()).toMatchObject({ done: false });
    // Người dùng dùng app rồi mới chạy lại, và vừa cài thêm claude.
    fs.writeFileSync(path.join(s.dataDir, "app.db"), "dữ liệu mới hơn");
    s.claude = "/opt/homebrew/bin/claude";
    s.installResult = OK;
    expect(await s.run()).toBe(0);
    expect([s.asked, s.lines[0]]).toEqual([1, "[restore] INFO data_kept"]);
    expect(fs.readFileSync(path.join(s.dataDir, "app.db"), "utf8")).toBe("dữ liệu mới hơn");
    expect(JSON.parse(s.installs[1]!.claudeConfig!)).toMatchObject({ command: "/opt/homebrew/bin/claude" });
    expect(s.installs[1]!.request).toEqual(s.installs[0]!.request);
    expect(s.state()).toMatchObject({ done: true });
  });

  it("lệnh install ném lỗi: cấu hình Claude CLI ở mã nguồn vẫn bị xoá", async () => {
    const s = await setup();
    Object.defineProperty(s, "installResult", { get: () => { throw new Error("bất ngờ"); } });
    await expect(s.run()).rejects.toThrow("bất ngờ");
    expect(s.installs[0]!.claudeConfig).not.toBeNull();
    expect(fs.existsSync(s.claudeConfig)).toBe(false);
  });

  it("đã cài mà app không lên: chạy lại chỉ start; bù cấu hình Claude CLI vào release nếu còn thiếu", async () => {
    const s = await setup();
    s.installResult = { lines: ["[service] FAIL install step=start_timeout"], exitCode: 1 };
    expect(await s.run()).toBe(1);
    s.markInstalled();
    s.startResult = { lines: ["[service] FAIL start start_timeout"], exitCode: 1 };
    expect([await s.run(), s.lines.includes("[restore] FAIL step=start")]).toEqual([1, true]);
    s.startResult = OK;
    expect(await s.run()).toBe(0);
    expect([s.installs.length, s.starts, s.asked]).toEqual([1, 2, 1]);
    const inRelease = path.join(s.root, "releases", "20270103-000000", "config", "claude-cli.local.json");
    expect(fs.statSync(inRelease).mode & 0o777).toBe(0o600);
    expect(s.state()).toMatchObject({ done: true });
  });

  it("bị tắt cứng giữa lúc install: lần sau xoá cấu hình Claude CLI còn sót ở mã nguồn, kể cả khi chỉ start hoặc đã xong", async () => {
    const s = await setup();
    s.installResult = { lines: [], exitCode: 1 };
    await s.run();
    s.markInstalled();
    for (const line of ["[restore] OK port=4317", "[restore] OK already_restored"]) {
      s.files.writeText(s.claudeConfig, "token còn sót");
      expect([await s.run(), s.lines.includes(line), fs.existsSync(s.claudeConfig)]).toEqual([0, true, false]);
    }
  });

  it("chạy lại qua start: biến CA/proxy vừa export mà bản cài chưa có thì vẫn nhắc (AC-10)", async () => {
    const s = await setup();
    s.installResult = { lines: [], exitCode: 1 };
    await s.run();
    s.markInstalled();
    s.env["HTTPS_PROXY"] = "http://proxy";
    expect([await s.run(), s.lines.includes("[restore] WARN env_needed name=HTTPS_PROXY")]).toEqual([0, true]);
  });

  it("không ghi được trạng thái cuối: app vẫn chạy, chỉ WARN; trạng thái cũ còn nguyên nên chạy lại được", async () => {
    const s = await setup();
    const real = s.target.replacePrivateText.bind(s.target);
    s.target.replacePrivateText = () => {
      throw new Error("ổ đầy");
    };
    expect([await s.run(), s.lines.includes("[restore] WARN state_not_cleared"), s.state()["done"]]).toEqual([0, true, false]);
    s.markInstalled();
    s.target.replacePrivateText = real;
    expect([await s.run(), s.state()["done"], fs.statSync(path.join(s.dataDir, "restore.json")).mode & 0o777]).toEqual([0, true, 0o600]);
    expect(tree(s.dataDir).some((f) => f.endsWith(".tmp"))).toBe(false);
  });

  it("dữ liệu của gói đã nhận nhưng tác vụ thuộc bản cài khác: already_installed, không gợi ý đổi tên dữ liệu", async () => {
    const s = await setup();
    s.installResult = { lines: [], exitCode: 2 };
    await s.run();
    s.markInstalled("/noi/khac");
    expect([await s.run(), s.lines.includes("[restore] FAIL already_installed"), s.lines.some((l) => l.includes(": mv "))]).toEqual([2, true, false]);
    expect(s.starts).toBe(0);
  });

  it("đã xong mà chạy lại: already_restored, không đụng gì", async () => {
    const s = await setup();
    await s.run();
    const before = tree(s.dataDir);
    expect([await s.run(), s.lines[0]]).toEqual([0, "[restore] OK already_restored"]);
    expect([s.asked, s.installs.length, s.starts, tree(s.dataDir)]).toEqual([1, 1, 0, before]);
  });
});
