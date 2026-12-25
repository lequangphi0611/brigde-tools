import path from "node:path";
import { describe, expect, it } from "vitest";
import { TASK_NAME } from "./domain/task-definition.ts";
import { InstallService, NO_GUI_SESSION_HINT, type InstallEnvironment, type InstallRequest } from "./install-service.ts";
import { FakeInstallFiles } from "./testing/fakes.ts";
import { makeFakes } from "./testing/setup.ts";

const HOME = "/Users/an";
const SOURCE = `${HOME}/Downloads/brigde-tools-main`;
const DATA_DIR = `${HOME}/.local/share/gh-issue-translator`;
const ROOT = `${HOME}/bridge-tools`;
const RELEASE = `${ROOT}/releases/20261203-101500`;
const SHORTCUT = `${HOME}/Desktop/Deploy Bridge Tools.command`;
const CELLAR = "/opt/homebrew/Cellar/node/22.13.0/bin/node";

const ENV: InstallEnvironment = {
  platform: "darwin",
  env: {
    npm_execpath: "/opt/homebrew/lib/node_modules/pnpm/bin/pnpm.cjs",
    GH_HOST: "gh.corp",
    PATH: `${SOURCE}/node_modules/.bin:/opt/homebrew/bin:/usr/bin:/bin`,
    HTTPS_PROXY: "http://u:p@proxy:8080",
    GH_TOKEN: "bi-mat",
    ANTHROPIC_API_KEY: "bi-mat",
  },
  homedir: HOME,
  sourceDir: SOURCE,
  nodePath: CELLAR,
  user: "an",
  realpath: (p) => (p === "/opt/homebrew/bin/node" ? CELLAR : p),
};

function setup(overrides: Partial<InstallEnvironment> = {}) {
  const f = makeFakes();
  const files = new FakeInstallFiles(f.log, path.posix);
  f.clock.set("2026-12-03T10:15:00Z");
  files.seed(`${DATA_DIR}/config.json`, "{}");
  files.seed(`${SOURCE}/package.json`, "{}");
  files.seed(`${SOURCE}/node_modules/x/index.js`, "");
  files.seed(`${SOURCE}/scripts/service/launcher.mjs`, "// launcher");
  files.seed(`${SOURCE}/config/claude-cli.local.json`, "{}");
  f.probe.set("none", "app");
  f.folders.desktopDir = `${HOME}/Desktop`;
  const preflight = { result: null as string | null, calls: 0 };
  const scheduler = Object.assign(f.scheduler, {
    preflight: async () => {
      preflight.calls++;
      f.log.push("task.preflight");
      return preflight.result;
    },
  });
  const service = new InstallService({ scheduler, probe: f.probe, packages: f.packages, files, clock: f.clock, sleeper: f.sleeper, folders: f.folders });
  const run = (request: InstallRequest = {}) => service.execute(request, { ...ENV, ...overrides });
  const wrote = () => f.log.some((l) => /^(mkdir|copy|write|remove):|^pnpm\.|^task\.(?!preflight)/.test(l));
  return { ...f, files, preflight, run, wrote };
}

describe("InstallService trên macOS: cài thành công (179, AC-1…AC-4)", () => {
  it("dựng release, ghi file, đăng ký LaunchAgent, chạy, ghi lối tắt", async () => {
    const s = setup();
    expect(await s.run()).toEqual({ lines: ["[service] OK install release=20261203-101500 port=4317", `[service] dir=${ROOT}`], exitCode: 0 });
    expect(s.log.filter((l) => l !== "probe")).toEqual([
      "task.preflight",
      `mkdir:${RELEASE}`,
      `copy:${RELEASE}`,
      `write:${RELEASE}/build-info.json`,
      "pnpm.install",
      "pnpm.build",
      `write:${ROOT}/launcher.mjs`,
      `write:${ROOT}/service.json`,
      `write:${ROOT}/bridge-tools`,
      `write:${ROOT}/current.txt`,
      "task.register",
      `task.run:${TASK_NAME}`,
      `write:${SHORTCUT}`,
    ]);
    expect(s.files.modes.get(SHORTCUT)).toBe(0o755);
    expect(s.files.readText(SHORTCUT)).toContain(`'${ROOT}/bridge-tools' deploy`);
    expect(s.files.exists(`${RELEASE}/package.json`)).toBe(true);
    expect(s.files.exists(`${RELEASE}/node_modules/x/index.js`)).toBe(false);
    expect(s.packages.logFiles).toEqual([`${ROOT}/logs/install.log`, `${ROOT}/logs/install.log`]);
    expect(s.scheduler.registered).toBeNull();
    expect(s.scheduler.registeredAgent).toMatchObject({ kind: "launch-agent", programArguments: ["/opt/homebrew/bin/node", `${ROOT}/launcher.mjs`], workingDirectory: ROOT });
  });

  it("service.json: node bền, PATH và biến của phiên, dataDir; không token; quyền 0600, lệnh 0755", async () => {
    const s = setup();
    await s.run();
    const text = s.files.readText(`${ROOT}/service.json`);
    expect(JSON.parse(text)).toEqual({
      port: 4317,
      nodePath: "/opt/homebrew/bin/node",
      taskName: TASK_NAME,
      env: {
        PATH: `/opt/homebrew/bin:/opt/homebrew/Cellar/node/22.13.0/bin:/usr/bin:/bin:/usr/local/bin:${HOME}/.local/bin:/usr/sbin:/sbin`,
        APP_DATA_DIR: DATA_DIR,
        GH_HOST: "gh.corp",
        HTTPS_PROXY: "http://u:p@proxy:8080",
      },
      installedAt: "2026-12-03T10:15:00.000Z",
    });
    expect(text).not.toContain("bi-mat");
    expect(s.files.modes.get(`${ROOT}/service.json`)).toBe(0o600);
    expect(s.files.modes.get(`${ROOT}/bridge-tools`)).toBe(0o755);
    expect(s.files.readText(`${ROOT}/bridge-tools`)).toContain("NODE='/opt/homebrew/bin/node'");
  });

  it("không ghi được lối tắt (macOS chặn Desktop): vẫn OK, chỉ WARN", async () => {
    const s = setup();
    s.files.failOn(`write:${SHORTCUT}`);
    expect(await s.run()).toEqual({ lines: [expect.stringContaining("OK install"), `[service] dir=${ROOT}`, "[service] WARN desktop_shortcut_failed"], exitCode: 0 });
  });

  it("dataDir theo XDG_DATA_HOME của phiên cài được ghi lại; ghHost từ config.json thì không ghi GH_HOST", async () => {
    const s = setup({ env: { ...ENV.env, GH_HOST: undefined, XDG_DATA_HOME: "/Volumes/d" } });
    s.files.seed("/Volumes/d/gh-issue-translator/config.json", '{"ghHost":"ghes.example"}');
    expect((await s.run()).exitCode).toBe(0);
    const { env } = JSON.parse(s.files.readText(`${ROOT}/service.json`)) as { env: Record<string, string> };
    expect(env["APP_DATA_DIR"]).toBe("/Volumes/d/gh-issue-translator");
    expect(env).not.toHaveProperty("GH_HOST");
  });

  it("--dir, --port, --commit; pnpm standalone không đuôi", async () => {
    const s = setup({ env: { ...ENV.env, npm_execpath: `${HOME}/Library/pnpm/pnpm` } });
    const r = await s.run({ dir: "/opt/công cụ", port: 5001, commit: "abc1234" });
    expect(r.lines).toEqual(["[service] OK install release=20261203-101500 port=5001", "[service] dir=/opt/công cụ"]);
    expect(JSON.parse(s.files.readText("/opt/công cụ/releases/20261203-101500/build-info.json")).commit).toBe("abc1234");
  });
});

describe("InstallService trên macOS: kiểm trước", () => {
  it.each<[string, Partial<InstallEnvironment>, InstallRequest, (s: ReturnType<typeof setup>) => void, string[]]>([
    ["không qua pnpm", { env: { ...ENV.env, npm_execpath: "" } }, {}, () => {}, ["[service] FAIL install not_via_pnpm"]],
    ["thiếu config.json", {}, {}, (s) => s.files.files.delete(`${DATA_DIR}/config.json`), ["[service] FAIL install config_missing"]],
    ["--dir trong Documents", {}, { dir: `${HOME}/Documents/bt` }, () => {}, ["[service] FAIL install install_dir_invalid reason=protected"]],
    ["--dir tương đối", {}, { dir: "bt" }, () => {}, ["[service] FAIL install install_dir_invalid reason=relative"]],
    ["--port sai", {}, { port: 80 }, () => {}, ["[service] FAIL install port_invalid"]],
    ["không có phiên đồ hoạ", {}, {}, (s) => (s.preflight.result = "no_gui_session"), ["[service] FAIL install no_gui_session", `[service] ${NO_GUI_SESSION_HINT}`]],
    ["đã cài", {}, {}, (s) => (s.scheduler.state = "ready"), ["[service] FAIL install already_installed"]],
    ["cổng có app", {}, {}, (s) => s.probe.set("app"), ["[service] FAIL install app_running port=4317"]],
  ])("%s: exit 2, không ghi gì", async (_n, env, request, prep, lines) => {
    const s = setup(env);
    prep(s);
    expect(await s.run(request)).toEqual({ lines, exitCode: 2 });
    expect(s.wrote()).toBe(false);
  });

  it("preflight chạy sau mọi kiểm đầu vào, trước already_installed", async () => {
    const s = setup();
    s.preflight.result = "no_gui_session";
    s.scheduler.state = "ready";
    expect((await s.run({ port: 80 })).lines).toEqual(["[service] FAIL install port_invalid"]);
    expect(s.preflight.calls).toBe(0);
    expect((await s.run()).lines[0]).toBe("[service] FAIL install no_gui_session");
  });

  it("launchctl hỏng: step=preflight kèm mã, exit 1, không ghi gì", async () => {
    const s = setup();
    s.preflight.result = "launchctl_timeout";
    expect(await s.run()).toEqual({ lines: ["[service] FAIL install step=preflight code=launchctl_timeout"], exitCode: 1 });
    expect(s.wrote()).toBe(false);
  });

  it("Linux: unsupported_platform, không gọi launchctl", async () => {
    const s = setup({ platform: "linux" });
    expect(await s.run()).toEqual({ lines: ["[service] FAIL install unsupported_platform"], exitCode: 2 });
    expect(s.log).toEqual([]);
  });

  it("launchctl từ chối lúc đăng ký: mã của launchctl, giữ file để cài lại", async () => {
    const s = setup();
    s.scheduler.registerError = "bootstrap_5";
    expect(await s.run()).toEqual({ lines: ["[service] FAIL install step=register_task code=bootstrap_5"], exitCode: 1 });
    expect(s.files.exists(`${ROOT}/current.txt`)).toBe(true);
  });
});
