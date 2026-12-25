import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MasterKeyRead } from "../../shared/ports/master-key-store.port.ts";
import { PACK_REQUIRED_FILES } from "./domain/pack-source.ts";
import { serializeServiceConfig, type ServiceConfig } from "./domain/service-config.ts";
import type { MovePackageBuilder, SealRequest } from "./move-package-builder.port.ts";
import { PackService } from "./pack-service.ts";
import type { PassphraseAnswer } from "./passphrase-prompt.port.ts";
import { runService, type RunServiceDeps } from "./run-service.ts";
import { makeFakes, ROOT, SERVICE_CONFIG, simulateApp } from "./testing/setup.ts";

const w = path.win32;
const RELEASE = `${ROOT}\\releases\\20261203-101500`;
const DATA = "C:\\Users\\u\\AppData\\Local\\gh-issue-translator";
const DOWNLOADS = "C:\\Users\\u\\Downloads";
const PASS = "mật khẩu dài đủ";
const SHA = "ab".repeat(32);
const ENV = { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local", https_proxy: "http://u:bi-mat-proxy@proxy" };
const MIGRATIONS = `${RELEASE}\\apps\\app\\src\\shared\\infrastructure\\sqlite\\migrations`;
const KEY: MasterKeyRead = { ok: true, key: { keyId: "0123abcd", bytes: new Uint8Array(32) } };

function setup(options: { service?: Partial<ServiceConfig>; config?: string | null; running?: boolean } = {}) {
  const f = makeFakes({ installed: true });
  const { files, log } = f;
  files.seed(`${ROOT}\\service.json`, serializeServiceConfig({ ...SERVICE_CONFIG, ...options.service }));
  for (const file of PACK_REQUIRED_FILES) files.seed(w.join(RELEASE, file), "");
  files.seed(`${MIGRATIONS}\\0001-a.sql`);
  files.seed(`${MIGRATIONS}\\0002-b.sql`);
  files.seed(`${RELEASE}\\config\\claude-cli.local.json`, JSON.stringify({ args: ["--settings", "C:\\Users\\u\\s.json"], env: { T: "token-gai-san" } }));
  files.seed("C:\\Users\\u\\s.json", "{}");
  if (options.config !== null) files.seed(`${DATA}\\config.json`, options.config ?? "{}");
  files.seed(`${DATA}\\app.db`, "x".repeat(2048));
  files.seed(`${DATA}\\logs\\app.log`, "log");
  files.seed(`${DATA}\\logs\\app.log.la`, "tên lạ");
  files.seed(`${ROOT}\\logs\\service.log`, "log");
  f.database.versions.set(`${DATA}\\app.db`, 2);
  simulateApp(f, { running: options.running ?? true });

  const lines: string[] = [];
  const sealed: SealRequest[] = [];
  const answers: PassphraseAnswer[] = [PASS, PASS].map((text) => ({ kind: "text", text }));
  const questions: string[] = [];
  /** Bước của `builder` sẽ hỏng, và việc chạy ngay trước khi nó hỏng. */
  const state = { fail: null as string | null, before: {} as Record<string, () => void>, interrupted: false, held: 0, key: KEY, skipped: [] as string[] };
  const op = (name: string, extra = "") => {
    log.push(`pack.${name}${extra}`);
    state.before[name]?.();
    if (state.fail === name) throw Object.assign(new Error(`C:\\duong\\dan ${PASS}`), { code: "ENOSPC" });
  };
  const builder: MovePackageBuilder = {
    listSource: (dir) => (expect(dir).toBe(RELEASE), ["package.json", "apps\\a.ts"]),
    removeLeftovers: (root, downloads) => (expect([root, downloads]).toEqual([ROOT, DOWNLOADS]), op("clean")),
    copySource: (root, name) => (op("copy"), `${root}\\pack-tmp\\${name}`),
    seal: async (request) => (sealed.push(request), op("seal"), state.skipped),
    publish: async (dir, downloads, checkpoint) => (op("publish"), checkpoint(), op("named"), { file: `${downloads}\\${w.basename(dir)}.tar.gz`, size: 3 * 1024 * 1024, sha256: SHA }),
  };
  f.confirm.answers = [true];
  const service = new PackService({
    ...f,
    builder,
    prompt: { ask: async (question) => (questions.push(question), answers.shift() ?? { kind: "cancelled" }) },
    interrupts: { hold: () => (state.held++, { interrupted: () => state.interrupted, release: () => void state.held-- }) },
    readMasterKey: (dir) => (expect(dir).toBe(`${DATA}\\secrets`), state.key),
    out: (line) => void lines.push(line),
  });
  const run = (platform = "win32") => service.execute({ platform, env: ENV, homedir: "C:\\Users\\u", tzOffsetMinutes: 420 }, ROOT);
  const status = () => lines.filter((l) => /^\[pack\] (?:STEP|WARN|OK|FAIL|CANCEL)/.test(l));
  /** Các thao tác có tác dụng, theo thứ tự. */
  const ops = () => log.filter((l) => /^(?:pack\.|task\.|db\.|lock\.|kill)/.test(l));
  return { ...f, lines, sealed, answers, questions, state, run, status, ops };
}

describe("pack: đường thành công (183, AC-1, AC-2, AC-4)", () => {
  it("chép mã nguồn khi app còn chạy, dừng, giữ khoá, gộp WAL, niêm phong, xuất file, rồi mới tắt tác vụ", async () => {
    const t = setup();
    expect(await t.run()).toBe(0);
    expect(t.ops()).toEqual([
      `lock.acquire:${ROOT}\\deploy.lock`,
      "pack.clean",
      "pack.copy",
      "task.end:Bridge Tools",
      `lock.acquire:${DATA}\\instance.lock`,
      `db.consolidate:${DATA}\\app.db`,
      "pack.seal",
      "pack.publish",
      "pack.named",
      "task.disable:Bridge Tools",
      "pack.clean",
      `lock.release:${DATA}\\instance.lock`,
      `lock.release:${ROOT}\\deploy.lock`,
    ]);
    expect(t.scheduler.state).toBe("disabled");
    expect(t.state.held).toBe(0);
    expect(t.status()).toEqual(["source", "stop", "seal", "archive", "disable"].map((s) => `[pack] STEP ${s}`).concat("[pack] OK release=20261203-101500 size=3.0MB"));
  });

  it("in đường dẫn file và lệnh dán được nguyên dòng; lệnh, mật khẩu, giá trị proxy, token không nằm trong dòng nào khác", async () => {
    const t = setup();
    await t.run();
    const name = t.sealed[0]!.header.name;
    expect(name).toMatch(/^bridge-tools-move-\d{8}-\d{6}$/);
    expect(t.lines).toContain(`[pack] file=${DOWNLOADS}\\${name}.tar.gz`);
    expect(t.lines.filter((l) => l.includes(SHA))).toEqual([`cd ~/Downloads && echo '${SHA}  ${name}.tar.gz' | shasum -a 256 -c && tar -xzf ${name}.tar.gz -C ~ && sh ~/${name}/setup-mac.sh`]);
    const all = t.lines.join("\n");
    for (const secret of [PASS, "bi-mat-proxy", "token-gai-san", "gh.corp"]) expect(all).not.toContain(secret);
    expect(all).toContain("máy này đang đặt HTTPS_PROXY");
    expect(all).toContain("Enable-ScheduledTask -TaskName 'Bridge Tools'");
  });

  it("các phần: đủ phần bắt buộc, khoá chủ, cấu hình Claude CLI, file settings, log đúng tên; bản kê theo bản đang chạy", async () => {
    const t = setup();
    await t.run();
    const { parts, header, passphrase } = t.sealed[0]!;
    expect(passphrase).toBe(PASS);
    expect(header).toMatchObject({ appVersion: "20261203-101500", commit: null });
    expect(parts).toEqual([
      { name: "origin.json", text: '{"masterKeyId":"0123abcd","networkEnv":["HTTPS_PROXY"]}\n' },
      { name: "app.db", file: `${DATA}\\app.db` },
      { name: "config.json", file: `${DATA}\\config.json` },
      { name: "service.json", file: `${ROOT}\\service.json` },
      { name: "ai-master.key", file: `${DATA}\\secrets\\ai-master.key` },
      { name: "claude-cli.json", file: `${RELEASE}\\config\\claude-cli.local.json` },
      { name: "claude-settings.json", file: "C:\\Users\\u\\s.json" },
      { name: "app-log.app.log", file: `${DATA}\\logs\\app.log`, optional: true },
      { name: "service-log.service.log", file: `${ROOT}\\logs\\service.log`, optional: true },
    ]);
  });

  it("claudeCliConfig trong config.json được dùng thay bản trong release; không có file thì không có phần đó", async () => {
    const t = setup({ config: JSON.stringify({ claudeCliConfig: "D:\\khac.json" }) });
    t.files.seed("D:\\khac.json", "{}");
    await t.run();
    expect(t.sealed[0]!.parts.filter((p) => p.name.startsWith("claude"))).toEqual([{ name: "claude-cli.json", file: "D:\\khac.json" }]);
    const missing = setup({ config: JSON.stringify({ claudeCliConfig: "D:\\khong-co.json" }) });
    await missing.run();
    expect(missing.sealed[0]!.parts.some((p) => p.name.startsWith("claude"))).toBe(false);
  });

  it("danh sách in trước câu hỏi; khoá chủ vừa được tạo sau đó vẫn vào gói", async () => {
    const t = setup();
    t.state.key = { ok: false, reason: "missing" };
    t.state.before = { copy: () => (t.state.key = KEY) };
    await t.run();
    expect(t.lines.find((l) => l.includes("khoá mở các key"))).toContain("không có trên máy này");
    expect(t.log.indexOf("confirm")).toBeLessThan(t.log.indexOf("pack.copy"));
    expect(t.sealed[0]!.parts.map((p) => p.name)).toContain("ai-master.key");
  });

  it("khoá chủ hỏng: vẫn đóng gói, danh sách nói rõ, gói không có phần khoá", async () => {
    const t = setup();
    t.state.key = { ok: false, reason: "invalid" };
    expect(await t.run()).toBe(0);
    expect(t.lines.find((l) => l.includes("khoá mở các key"))).toContain("KHÔNG mang theo");
    expect(t.sealed[0]!.parts[0]).toMatchObject({ text: expect.stringContaining('"masterKeyId":null') });
    expect(t.sealed[0]!.parts.map((p) => p.name)).not.toContain("ai-master.key");
  });

  it.each([
    ["lệnh tắt bị từ chối", (t: ReturnType<typeof setup>) => void (t.scheduler.disableError = "access_denied")],
    ["lệnh tắt không báo lỗi mà tác vụ vẫn bật", (t: ReturnType<typeof setup>) => void (t.scheduler.disableWorks = false)],
  ])("%s: gói vẫn dùng được, có cách tắt tay", async (_name, arrange) => {
    const t = setup();
    arrange(t);
    expect(await t.run()).toBe(0);
    expect(t.status()).toContain("[pack] WARN task_not_disabled");
    expect(t.lines.join("\n")).toContain("Disable-ScheduledTask -TaskName 'Bridge Tools'");
  });

  it("log không đọc được chỉ là cảnh báo; không dọn được phần dở cũng vậy", async () => {
    const t = setup();
    t.state.skipped = ["app-log.app.log"];
    t.state.before = { publish: () => (t.state.fail = "clean") };
    expect(await t.run()).toBe(0);
    expect(t.status()).toEqual(expect.arrayContaining(["[pack] WARN log_skipped name=app-log.app.log", "[pack] WARN leftover"]));
  });

  it("đóng gói lại khi tác vụ đang tắt và app không chạy (AC-4b)", async () => {
    const t = setup({ running: false });
    t.scheduler.state = "disabled";
    expect(await t.run()).toBe(0);
    expect(t.ops().filter((l) => l.startsWith("task."))).toEqual(["task.disable:Bridge Tools"]);
    expect(t.scheduler.state).toBe("disabled");
  });
});

describe("pack: kiểm trước (183, AC-2b)", () => {
  type Setup = ReturnType<typeof setup>;
  it.each<[string, () => Setup]>([
    ["not_installed", () => { const t = setup(); t.files.files.delete(`${ROOT}\\service.json`); return t; }],
    ["not_installed", () => { const t = setup(); t.scheduler.state = "missing"; return t; }],
    ["current_invalid", () => { const t = setup(); t.files.files.set(`${ROOT}\\current.txt`, "..\\x"); return t; }],
    ["release_incomplete", () => { const t = setup(); t.files.files.delete(`${RELEASE}\\scripts\\service\\setup-mac.sh`); return t; }],
    ["deploy_in_progress", () => { const t = setup(); t.dirLock.busy.set(`${ROOT}\\deploy.lock`, Infinity); return t; }],
    ["config_missing", () => setup({ config: null })],
    ["config_invalid field=(root)", () => setup({ config: "{" })],
    ["config_invalid field=ghHost", () => setup({ service: { env: {} } })],
    ["config_invalid field=pollIntervalMin", () => setup({ config: '{"pollIntervalMin":0}' })],
    ["config_invalid field=port", () => setup({ service: { port: 80 } })],
    ["config_invalid field=APP_DATA_DIR", () => setup({ service: { env: { APP_DATA_DIR: "tuong-doi" } } })],
    ["db_missing", () => { const t = setup(); t.database.versions.clear(); return t; }],
    ["db_newer_than_release", () => { const t = setup(); t.database.versions.set(`${DATA}\\app.db`, 3); return t; }],
    ["db_corrupt", () => { const t = setup(); t.database.schemaVersion = () => { throw new Error("hỏng"); }; return t; }],
    ["running_outside_task port=4317", () => { const t = setup(); t.scheduler.state = "ready"; return t; }],
    ["port_in_use port=4317", () => { const t = setup(); t.probe.set("other"); return t; }],
    ["downloads_not_found", () => { const t = setup(); t.folders.downloadsDir = null; return t; }],
  ])("%s: dừng trước khi hỏi, app vẫn chạy, không ghi gì", async (code, arrange) => {
    const t = arrange();
    expect(await t.run()).toBe(2);
    expect(t.status()).toEqual([`[pack] FAIL ${code}`]);
    expect(t.confirm.questions).toEqual([]);
    expect(t.ops().filter((l) => !l.startsWith("lock."))).toEqual([]);
    expect(t.dirLock.held.size).toBe(0);
  });

  it("hệ khác Windows bị từ chối", async () => {
    const t = setup();
    expect(await t.run("darwin")).toBe(2);
    expect(t.lines).toEqual(["[pack] FAIL unsupported_platform"]);
  });
});

describe("pack: xác nhận và mật khẩu (183, AC-2, AC-3)", () => {
  const untouched = (t: ReturnType<typeof setup>) => {
    expect(t.ops().filter((l) => !l.startsWith("lock."))).toEqual([]);
    expect(t.scheduler.state).toBe("running");
    expect(t.dirLock.held.size).toBe(0);
  };

  it("trả lời khác y → CANCEL, mã 0, chưa hỏi mật khẩu", async () => {
    const t = setup();
    t.confirm.answers = [false];
    expect(await t.run()).toBe(0);
    expect(t.status()).toEqual(["[pack] CANCEL"]);
    expect(t.questions).toEqual([]);
    untouched(t);
  });

  it("quá ngắn hoặc hai lần khác nhau thì hỏi lại; gõ lại khác dạng dấu (NFD) vẫn là khớp", async () => {
    const t = setup();
    // 12 đơn vị khi viết rời dấu, nhưng chỉ 6 chữ.
    t.answers.splice(0, Infinity, ...["ngắn quá", "ạ".repeat(6).normalize("NFD"), PASS, "mật khẩu khác hẳn", PASS, PASS.normalize("NFD")].map((text) => ({ kind: "text" as const, text })));
    expect(await t.run()).toBe(0);
    expect(t.status().slice(0, 3)).toEqual(["[pack] WARN passphrase_too_short", "[pack] WARN passphrase_too_short", "[pack] WARN passphrase_mismatch"]);
    expect(t.log.slice(0, t.log.indexOf("pack.copy")).some((l) => l.startsWith("task."))).toBe(false);
  });

  it.each([
    [{ kind: "cancelled" }, "CANCEL"],
    [{ kind: "no_terminal" }, "FAIL no_terminal"],
  ] as const)("%j → %s, mã 2, app vẫn chạy", async (answer, line) => {
    const t = setup();
    t.answers.splice(0, Infinity, answer);
    expect(await t.run()).toBe(2);
    expect(t.status()).toEqual([`[pack] ${line}`]);
    untouched(t);
  });
});

describe("pack: lỗi giữa chừng (183, AC-5)", () => {
  const failed = (t: ReturnType<typeof setup>) => t.status().at(-1);

  it.each([
    ["copy", "source", false],
    ["seal", "seal", true],
    ["publish", "archive", true],
  ] as const)("%s hỏng: nhả khoá, dọn, app chạy lại, tác vụ không bị tắt, không lộ thông điệp lỗi", async (fail, step, stopped) => {
    const t = setup();
    t.state.fail = fail;
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe(`[pack] FAIL step=${step} reason=ENOSPC restart=ok`);
    expect(t.scheduler.state).toBe("running");
    expect(t.ops().filter((l) => l.startsWith("task."))).toEqual(stopped ? ["task.end:Bridge Tools", "task.run:Bridge Tools"] : []);
    if (stopped) expect(t.log.indexOf(`lock.release:${DATA}\\instance.lock`)).toBeLessThan(t.log.indexOf("task.run:Bridge Tools"));
    expect(t.log.filter((l) => l === "pack.clean")).toHaveLength(2);
    expect([t.dirLock.held.size, t.state.held]).toEqual([0, 0]);
    expect(t.lines.join("\n")).not.toMatch(/duong|tar\.gz/);
    expect(t.lines.join("\n")).not.toContain(PASS);
  });

  it("DB hỏng → step=seal reason=corrupt; không niêm phong gì", async () => {
    const t = setup();
    t.database.consolidateError = "corrupt";
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe("[pack] FAIL step=seal reason=corrupt restart=ok");
    expect(t.sealed).toEqual([]);
  });

  it("app khác đang giữ dữ liệu → data_dir_busy", async () => {
    const t = setup();
    t.dirLock.busy.set(`${DATA}\\instance.lock`, Infinity);
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe("[pack] FAIL step=stop reason=data_dir_busy restart=ok");
  });

  it("app không dừng được → stop_timeout, không đụng DB", async () => {
    const t = setup();
    t.scheduler.onEnd = null;
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe("[pack] FAIL step=stop reason=stop_timeout restart=ok");
    expect(t.ops().some((l) => l.startsWith("db."))).toBe(false);
  });

  it("app không chạy lại được → restart=failed kèm chỗ xem log", async () => {
    const t = setup();
    t.state.fail = "seal";
    t.scheduler.runError = "access_denied";
    expect(await t.run()).toBe(1);
    expect(t.lines.slice(-2)).toEqual(["[pack] FAIL step=seal reason=ENOSPC restart=failed", `[pack] log=${ROOT}\\logs\\service.log`]);
  });

  it("app vốn không chạy thì để nguyên", async () => {
    const t = setup({ running: false });
    t.scheduler.state = "disabled";
    t.state.fail = "seal";
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe("[pack] FAIL step=seal reason=ENOSPC restart=not_needed");
    expect(t.scheduler.state).toBe("disabled");
  });

  it.each([
    ["copy", "source"],
    ["seal", "seal"],
  ])("Ctrl+C lúc %s: dừng ở ranh giới bước, app chạy lại", async (at, step) => {
    const t = setup();
    t.state.before = { [at]: () => (t.state.interrupted = true) };
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe(`[pack] FAIL step=${step} reason=interrupted restart=ok`);
    expect(t.log).not.toContain("pack.publish");
    expect(t.scheduler.state).toBe("running");
  });

  it("Ctrl+C lúc đang nén mà tar vẫn chạy xong (tar.exe không nhận Ctrl+C): vẫn dừng, app chạy lại", async () => {
    const t = setup();
    t.state.before = { publish: () => (t.state.interrupted = true) };
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe("[pack] FAIL step=archive reason=interrupted restart=ok");
    expect(t.log).not.toContain("pack.named");
    expect(t.scheduler.state).toBe("running");
  });

  it.each([
    ["khoá chủ", "ai-master.key", (t: ReturnType<typeof setup>) => void (t.state.key = { ok: false, reason: "invalid" })],
    ["cấu hình Claude CLI", "claude-cli.json", (t: ReturnType<typeof setup>) => void t.files.files.delete(`${RELEASE}\\config\\claude-cli.local.json`)],
  ])("%s đã hứa là có mà lúc niêm phong không đọc được: dừng, không giao gói thiếu", async (_name, part, vanish) => {
    const t = setup();
    t.state.before = { copy: () => vanish(t) };
    expect(await t.run()).toBe(1);
    expect(t.status()).toContain(`[pack] WARN part_missing name=${part}`);
    expect(failed(t)).toBe("[pack] FAIL step=seal reason=contents_changed restart=ok");
    expect(t.sealed).toEqual([]);
  });

  it("app vừa lên trong lúc gõ mật khẩu: lỗi thì vẫn được chạy lại", async () => {
    const t = setup({ running: false });
    t.state.before = { copy: () => void ((t.scheduler.state = "running"), t.probe.set("app")) };
    t.state.fail = "seal";
    expect(await t.run()).toBe(1);
    expect(failed(t)).toBe("[pack] FAIL step=seal reason=ENOSPC restart=ok");
    expect(t.scheduler.state).toBe("running");
  });

  it("Ctrl+C sau khi file gói đã có tên cuối thì không bỏ gói", async () => {
    const t = setup();
    t.state.before = { named: () => (t.state.interrupted = true) };
    expect(await t.run()).toBe(0);
    expect(t.scheduler.state).toBe("disabled");
  });

  it("lỗi không lường trước lúc kiểm trước: một dòng, nhả khoá", async () => {
    const t = setup();
    t.folders.downloads = async () => {
      throw new Error(PASS);
    };
    expect(await t.run()).toBe(1);
    expect(t.lines).toEqual(["[pack] FAIL unexpected code=unknown"]);
    expect(t.dirLock.held.size).toBe(0);
  });
});

describe("runService: pack (183)", () => {
  const deps = (fromInstallDir: boolean, pack?: () => Promise<0 | 1 | 2>) => ({ fromInstallDir, ...(pack ? { pack } : {}) }) as unknown as RunServiceDeps;
  it("chỉ chạy từ thư mục cài, không nhận đối số", async () => {
    let calls = 0;
    const pack = async () => (calls++, 1 as const);
    expect(await runService(["pack"], deps(true, pack))).toEqual({ lines: [], exitCode: 1 });
    expect(await runService(["pack"], deps(false, pack))).toEqual({ lines: ["[pack] FAIL run_from_install"], exitCode: 2 });
    for (const args of [["pack", "--yes"], ["pack", "mat-khau"]]) expect(await runService(args, deps(true, pack))).toMatchObject({ exitCode: 2, lines: expect.arrayContaining(["[service] FAIL usage"]) });
    expect(await runService(["pack"], deps(true))).toMatchObject({ exitCode: 2 });
    expect(calls).toBe(1);
  });
});
