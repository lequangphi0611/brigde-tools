import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { InstallService, type InstallEnvironment, type InstallRequest } from "./install-service.ts";
import { TASK_NAME } from "./domain/task-definition.ts";
import { makeFakes } from "./testing/setup.ts";
import { GH_HOST_UNSET_HINT } from "../../shared/infrastructure/gh-host.ts";

const SOURCE = "C:\\Users\\an\\Downloads\\brigde-tools-main";
const DATA_DIR = "C:\\Users\\an\\AppData\\Local\\gh-issue-translator";
const ROOT = "C:\\tools\\bridge-tools";
const NOW = "2026-12-03T10:15:00Z";
const RELEASE = `${ROOT}\\releases\\20261203-101500`;

const ENV: InstallEnvironment = {
  platform: "win32",
  env: { npm_execpath: "C:\\pnpm\\pnpm.cjs", GH_HOST: "gh.corp", LOCALAPPDATA: "C:\\Users\\an\\AppData\\Local" },
  homedir: "C:\\Users\\an",
  sourceDir: SOURCE,
  nodePath: "C:\\Program Files\\nodejs\\node.exe",
  user: "CORP\\an",
};

function setup(overrides: Partial<InstallEnvironment> = {}, seedClaudeConfig = true) {
  const f = makeFakes();
  f.clock.set(NOW);
  f.files.seed(path.join(DATA_DIR, "config.json"), "{}");
  f.files.seed(`${SOURCE}\\package.json`, "{}");
  f.files.seed(`${SOURCE}\\apps\\app\\src\\main.ts`, "");
  f.files.seed(`${SOURCE}\\node_modules\\x\\index.js`, "");
  f.files.seed(`${SOURCE}\\apps\\app\\node_modules\\y\\index.js`, "");
  f.files.seed(`${SOURCE}\\apps\\app\\web\\dist\\index.html`, "");
  f.files.seed(`${SOURCE}\\.git\\HEAD`, "");
  f.files.seed(`${SOURCE}\\logs\\app.log`, "");
  f.files.seed(`${SOURCE}\\data.db`, "");
  f.files.seed(`${SOURCE}\\scripts\\service\\launcher.mjs`, "// launcher");
  if (seedClaudeConfig) f.files.seed(`${SOURCE}\\config\\claude-cli.local.json`, "{}");
  f.probe.set("none", "app");
  const environment = { ...ENV, ...overrides };
  const service = new InstallService({ scheduler: f.scheduler, probe: f.probe, packages: f.packages, files: f.files, clock: f.clock, sleeper: f.sleeper, folders: f.folders });
  const run = (request: InstallRequest = {}) => service.execute(request, environment);
  /** Mọi thao tác ghi sau khi seed (log ghi từ lúc gọi). */
  return { ...f, run };
}

function writtenAnything(s: ReturnType<typeof setup>): boolean {
  return s.log.some((l) => /^(mkdir|copy|write|remove):/.test(l) || l.startsWith("pnpm.") || l.startsWith("task."));
}

describe("InstallService: kiểm trước (AC-6)", () => {
  const cases: Array<[string, Partial<InstallEnvironment>, InstallRequest, (s: ReturnType<typeof setup>) => void, string]> = [
    ["không phải Windows", { platform: "linux" }, {}, () => {}, "[service] FAIL install unsupported_platform"],
    ["không qua pnpm", { env: { ...ENV.env, npm_execpath: undefined } }, {}, () => {}, "[service] FAIL install not_via_pnpm"],
    ["npm_execpath .cmd", { env: { ...ENV.env, npm_execpath: "C:\\pnpm\\pnpm.cmd" } }, {}, () => {}, "[service] FAIL install not_via_pnpm"],
    ["không có config.json", {}, {}, (s) => s.files.files.delete(path.join(DATA_DIR, "config.json")), "[service] FAIL install config_missing"],
    ["config.json sai", {}, {}, (s) => s.files.files.set(path.join(DATA_DIR, "config.json"), '{"pollIntervalMin":0}'), "[service] FAIL install config_invalid field=pollIntervalMin"],
    ["APP_DATA_DIR tương đối", { env: { ...ENV.env, APP_DATA_DIR: "rel" } }, {}, () => {}, "[service] FAIL install config_invalid field=APP_DATA_DIR"],
    ["--dir tương đối", {}, { dir: "tools" }, () => {}, "[service] FAIL install install_dir_invalid reason=relative"],
    ["--dir UNC", {}, { dir: "\\\\srv\\share\\bt" }, () => {}, "[service] FAIL install install_dir_invalid reason=unc"],
    ["--dir trong nguồn", {}, { dir: `${SOURCE}\\out` }, () => {}, "[service] FAIL install install_dir_invalid reason=inside_source"],
    ["--dir chứa nguồn", {}, { dir: "C:\\Users\\an" }, () => {}, "[service] FAIL install install_dir_invalid reason=contains_source"],
    ["--port thấp", {}, { port: 80 }, () => {}, "[service] FAIL install port_invalid"],
    ["--port NaN", {}, { port: Number.NaN }, () => {}, "[service] FAIL install port_invalid"],
    ["--commit sai", {}, { commit: "xyz" }, () => {}, "[service] FAIL install commit_invalid"],
    ["task đã có", {}, {}, (s) => (s.scheduler.state = "ready"), "[service] FAIL install already_installed"],
    ["đã có app trên cổng", {}, {}, (s) => s.probe.set("app"), "[service] FAIL install app_running port=4317"],
    ["cổng bị chiếm", {}, { port: 5000 }, (s) => s.probe.set("other"), "[service] FAIL install port_in_use port=5000"],
  ];
  it.each(cases)("%s: một dòng FAIL, exit 2, không ghi gì", async (_n, env, req, prep, line) => {
    const s = setup(env);
    prep(s);
    const r = await s.run(req);
    expect(r).toEqual({ lines: [line], exitCode: 2 });
    expect(writtenAnything(s)).toBe(false);
    expect(r.lines.join("\n")).not.toMatch(/gh\.corp|C:\\/);
  });

  it("dừng ở lỗi đầu tiên theo thứ tự bảng", async () => {
    const s = setup({ platform: "linux", env: {} });
    expect((await s.run({ dir: "x", port: 1 })).lines).toEqual(["[service] FAIL install unsupported_platform"]);
  });
});

describe("InstallService: máy chủ GitHub từ config.json (181)", () => {
  const noEnv = { env: { ...ENV.env, GH_HOST: undefined } };
  const UNSET = ["[service] FAIL install gh_host_unset", `[service] ${GH_HOST_UNSET_HINT}`];
  const configFile = path.join(DATA_DIR, "config.json");

  it.each<[string, Partial<InstallEnvironment>, string | null]>([
    ["không biến, config không có khoá", noEnv, "{}"],
    ["biến toàn khoảng trắng", { env: { ...ENV.env, GH_HOST: " " } }, "{}"],
    ["không biến, thiếu config.json", noEnv, null],
    ["không biến, config hỏng", noEnv, "{nope"],
    ["không biến, APP_DATA_DIR tương đối", { env: { ...ENV.env, GH_HOST: undefined, APP_DATA_DIR: "rel" } }, "{}"],
  ])("AC-3: %s: gh_host_unset kèm dòng chỉ khoá ghHost, exit 2, không ghi gì", async (_n, env, content) => {
    const s = setup(env);
    if (content === null) s.files.files.delete(configFile);
    else s.files.files.set(configFile, content);
    expect(await s.run()).toEqual({ lines: UNSET, exitCode: 2 });
    expect(writtenAnything(s)).toBe(false);
  });

  it.each([ENV.env, noEnv.env])("AC-4: ghHost sai: config_invalid field=ghHost, không in giá trị %#", async (env) => {
    const s = setup({ env });
    s.files.files.set(configFile, '{"ghHost":"https://secret.example"}');
    expect(await s.run()).toEqual({ lines: ["[service] FAIL install config_invalid field=ghHost"], exitCode: 2 });
    expect(writtenAnything(s)).toBe(false);
  });

  it("AC-5: chỉ có config.json: cài được, service.json không ghi GH_HOST", async () => {
    const s = setup(noEnv);
    s.files.files.set(configFile, '{"ghHost":"ghes.example"}');
    expect((await s.run()).exitCode).toBe(0);
    expect(JSON.parse(s.files.readText(`${ROOT}\\service.json`)).env).toEqual({});
  });

  it("AC-5: phiên cài có GH_HOST: service.json ghi như cũ, dù config có ghHost", async () => {
    const s = setup();
    s.files.files.set(configFile, '{"ghHost":"other.example"}');
    expect((await s.run()).exitCode).toBe(0);
    expect(JSON.parse(s.files.readText(`${ROOT}\\service.json`)).env).toEqual({ GH_HOST: "gh.corp" });
  });
});

describe("InstallService: cài thành công (AC-7, AC-8, AC-9)", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup();
  });

  it("các bước đúng thứ tự, chép có lọc, ghi build-info/service.json/current.txt, in OK + dir", async () => {
    const r = await s.run();
    expect(r).toEqual({ lines: ["[service] OK install release=20261203-101500 port=4317", `[service] dir=${ROOT}`], exitCode: 0 });
    const steps = s.log.filter((l) => !l.startsWith("probe"));
    expect(steps).toEqual([
      `mkdir:${RELEASE}`,
      `copy:${RELEASE}`,
      `write:${RELEASE}\\build-info.json`,
      "pnpm.install",
      "pnpm.build",
      `write:${ROOT}\\launcher.mjs`,
      `write:${ROOT}\\service.json`,
      `write:${ROOT}\\bridge-tools.cmd`,
      `write:${ROOT}\\current.txt`,
      "task.register",
      `task.run:${TASK_NAME}`,
      "write:C:\\Users\\u\\Desktop\\Deploy Bridge Tools.cmd",
    ]);
    expect(s.packages.calls).toEqual([`install:${RELEASE}`, `build:${RELEASE}`]);
    const keys = [...s.files.files.keys()].filter((k) => k.startsWith(RELEASE)).map((k) => k.slice(RELEASE.length + 1));
    expect(keys.sort()).toEqual(["apps\\app\\src\\main.ts", "build-info.json", "config\\claude-cli.local.json", "package.json", "scripts\\service\\launcher.mjs"]);
    expect(JSON.parse(s.files.files.get(`${RELEASE}\\build-info.json`)!)).toEqual({ version: "20261203-101500", commit: null, builtAt: "2026-12-03T10:15:00.000Z" });
    expect(JSON.parse(s.files.files.get(`${ROOT}\\service.json`)!)).toEqual({
      port: 4317,
      nodePath: ENV.nodePath,
      taskName: "Bridge Tools",
      env: { GH_HOST: "gh.corp" },
      installedAt: "2026-12-03T10:15:00.000Z",
    });
    expect(s.files.files.get(`${ROOT}\\launcher.mjs`)).toBe("// launcher");
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe("20261203-101500");
    expect(s.files.files.get(`${ROOT}\\bridge-tools.cmd`)).toContain("BRIDGE_TOOLS_ROOT");
    expect(s.scheduler.registered?.action.workingDirectory).toBe(ROOT);
    expect(s.scheduler.registered?.principal.user).toBe("CORP\\an");
  });

  it("--dir có dấu: bridge-tools.cmd không nhúng đường dẫn cài (cmd đọc theo code page OEM)", async () => {
    s = setup();
    const dir = "C:\\tools\\Công cụ Việt";
    const r = await s.run({ dir });
    expect(r.exitCode).toBe(0);
    const cmd = s.files.files.get(`${dir}\\bridge-tools.cmd`)!;
    expect(cmd).toContain("%~dp0");
    expect(cmd).not.toContain("Công cụ");
  });

  it("--dir, --port; APP_DATA_DIR của phiên vào service.json.env", async () => {
    s = setup({ env: { ...ENV.env, APP_DATA_DIR: "D:\\data" } });
    s.files.seed(path.join("D:\\data", "config.json"), "{}");
    const r = await s.run({ dir: "D:\\apps\\bt", port: 5001 });
    expect(r.lines[0]).toBe("[service] OK install release=20261203-101500 port=5001");
    expect(r.lines[1]).toBe("[service] dir=D:\\apps\\bt");
    expect(JSON.parse(s.files.files.get("D:\\apps\\bt\\service.json")!)).toMatchObject({ port: 5001, env: { GH_HOST: "gh.corp", APP_DATA_DIR: "D:\\data" } });
    expect(s.probe.calls.every((c) => c.port === 5001)).toBe(true);
  });

  it("commit lấy từ tên thư mục nguồn; cờ thắng", async () => {
    const SHA = "0123456789abcdef0123456789abcdef01234567";
    const src = `C:\\Users\\an\\Downloads\\brigde-tools-${SHA}`;
    s = setup({ sourceDir: src });
    s.files.seed(`${src}\\scripts\\service\\launcher.mjs`, "x");
    await s.run();
    expect(JSON.parse(s.files.files.get(`${RELEASE}\\build-info.json`)!).commit).toBe(SHA);
    s = setup({ sourceDir: src });
    s.files.seed(`${src}\\scripts\\service\\launcher.mjs`, "x");
    await s.run({ commit: "abc1234" });
    expect(JSON.parse(s.files.files.get(`${RELEASE}\\build-info.json`)!).commit).toBe("abc1234");
  });

  it("thiếu config/*.local.json: WARN trước dòng OK, vẫn cài", async () => {
    s = setup({}, false);
    const r = await s.run();
    expect(r.exitCode).toBe(0);
    expect(r.lines).toEqual(["[service] WARN claude_config_missing", "[service] OK install release=20261203-101500 port=4317", `[service] dir=${ROOT}`]);
  });

  it("chờ app trả lời tới 60 giây rồi mới OK", async () => {
    s.probe.set("none", "none", "none", "app");
    expect((await s.run()).exitCode).toBe(0);
    expect(s.probe.calls.length).toBe(4);
  });
});

describe("InstallService: bước cài thất bại (AC-11)", () => {
  it.each([
    ["pnpm_install", (s: ReturnType<typeof setup>) => (s.packages.failInstall = { ok: false, exitCode: 1 })],
    ["pnpm_build", (s: ReturnType<typeof setup>) => (s.packages.failBuild = { ok: false, exitCode: 2 })],
  ])("%s: exit 1, không current.txt, không task, xoá release", async (step, prep) => {
    const s = setup();
    prep(s);
    const r = await s.run();
    expect(r).toEqual({ lines: [`[service] FAIL install step=${step} exit=${step === "pnpm_install" ? 1 : 2}`, `[service] log=${ROOT}\\logs\\install.log`], exitCode: 1 });
    expect(s.files.files.has(`${ROOT}\\current.txt`)).toBe(false);
    expect(s.log).not.toContain("task.register");
    expect([...s.files.files.keys()].some((k) => k.startsWith(RELEASE))).toBe(false);
    expect(s.log).toContain(`remove:${RELEASE}`);
  });

  it("chép lỗi: step=copy", async () => {
    const s = setup();
    s.files.failOn("copy:");
    expect((await s.run()).lines).toEqual(["[service] FAIL install step=copy"]);
    expect(s.log).toContain(`remove:${RELEASE}`);
  });

  it.each(["build-info.json", "launcher.mjs", "service.json", "bridge-tools.cmd", "current.txt"])("ghi %s lỗi: step=write_files, dọn release", async (name) => {
    const s = setup();
    s.files.failOn(`write:${name === "build-info.json" ? RELEASE + "\\" : ROOT + "\\"}${name}`);
    const r = await s.run();
    expect(r).toEqual({ lines: ["[service] FAIL install step=write_files"], exitCode: 1 });
    expect(s.log).toContain(`remove:${RELEASE}`);
    expect(s.log).not.toContain("task.register");
  });

  it("dọn lỗi: in thêm dòng dir= của release", async () => {
    const s = setup();
    s.packages.failBuild = { ok: false, exitCode: 1 };
    s.files.failOn("remove:");
    expect((await s.run()).lines).toEqual([`[service] dir=${RELEASE}`, "[service] FAIL install step=pnpm_build exit=1", `[service] log=${ROOT}\\logs\\install.log`]);
  });

  it("pnpm nhận đường dẫn install.log ngoài release; exit không rõ -> exit=none", async () => {
    const s = setup();
    s.packages.failBuild = { ok: false, exitCode: null };
    const r = await s.run();
    expect(s.packages.logFiles).toEqual([`${ROOT}\\logs\\install.log`, `${ROOT}\\logs\\install.log`]);
    expect(r.lines[0]).toBe("[service] FAIL install step=pnpm_build exit=none");
  });
});

describe("InstallService: đăng ký / chạy task (AC-12)", () => {
  it("register bị từ chối: step=register_task code, giữ file", async () => {
    const s = setup();
    s.scheduler.registerError = "access_denied";
    const r = await s.run();
    expect(r).toEqual({ lines: ["[service] FAIL install step=register_task code=access_denied"], exitCode: 1 });
    expect(s.files.files.has(`${ROOT}\\current.txt`)).toBe(true);
    expect(s.log.some((l) => l.startsWith("remove:"))).toBe(false);
    expect(s.log.some((l) => l.startsWith("task.run"))).toBe(false);
  });

  it("run bị từ chối: step=run_task", async () => {
    const s = setup();
    s.scheduler.runError = "access_denied";
    expect((await s.run()).lines).toEqual(["[service] FAIL install step=run_task code=access_denied"]);
  });

  it("app không trả lời 60 giây: start_timeout + dòng log=, task vẫn đăng ký", async () => {
    const s = setup();
    s.probe.set("none");
    const r = await s.run();
    expect(r).toEqual({ lines: ["[service] FAIL install step=start_timeout", `[service] log=${ROOT}\\logs\\service.log`], exitCode: 1 });
    expect(s.scheduler.state).toBe("running");
    expect(s.clock.now().getTime() - new Date(NOW).getTime()).toBeGreaterThanOrEqual(60_000);
  });
});

describe("InstallService: lối tắt Desktop (AC-16)", () => {
  it("ghi Deploy Bridge Tools.cmd lên Desktop sau khi cài xong", async () => {
    const s = setup();
    const r = await s.run();
    expect(r.exitCode).toBe(0);
    const text = s.files.readTextOrNull("C:\\Users\\u\\Desktop\\Deploy Bridge Tools.cmd")!;
    expect(text).toContain("rem bridge-tools-deploy-shortcut");
    expect(text).toContain(`call "${ROOT}\\bridge-tools.cmd" deploy`);
    const ok = s.log.findIndex((l) => l.startsWith("task.run"));
    expect(s.log.findIndex((l) => l.includes("Deploy Bridge Tools.cmd"))).toBeGreaterThan(ok);
  });
  it("Desktop không xác định hoặc ghi lỗi: WARN desktop_shortcut_failed sau dòng OK, vẫn exit 0", async () => {
    const s = setup();
    s.folders.desktopDir = null;
    expect(await s.run()).toEqual({ lines: ["[service] OK install release=20261203-101500 port=4317", `[service] dir=${ROOT}`, "[service] WARN desktop_shortcut_failed"], exitCode: 0 });
    const t = setup();
    t.files.failOn("Deploy Bridge Tools.cmd");
    const r = await t.run();
    expect(r.exitCode).toBe(0);
    expect(r.lines.at(-1)).toBe("[service] WARN desktop_shortcut_failed");
  });
});
