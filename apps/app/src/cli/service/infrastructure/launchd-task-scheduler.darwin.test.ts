import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { launchAgentDefinition } from "../domain/launch-agent.ts";
import { TASK_NAME, taskDefinition } from "../domain/task-definition.ts";
import { FakeSleeper } from "../testing/fakes.ts";
import { isLabelDisabled, parseLaunchctlPrint } from "./launchctl-output.ts";
import { LaunchdTaskScheduler } from "./launchd-task-scheduler.ts";
import { NodeInstallFiles } from "./node-install-files.ts";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "testing", "fake-launchctl.mjs");
const dirs: string[] = [];
afterEach(() => {
  delete process.env["FAKE_LAUNCHCTL_STATE"];
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

interface FakeState {
  session: boolean;
  loaded: boolean;
  running: boolean;
  disabled: boolean;
  disabledValue?: string;
  runAtLoad?: boolean;
  lastExit?: number | string;
  fail?: Record<string, number>;
  failEffect?: string[];
  lingerPrints?: number;
  hiddenPrints?: number;
  exitPrints?: number;
  mode?: string;
  calls?: string[][];
}

const D = "gui/501";
const S = `${D}/local.bridge-tools`;

function setup(initial: Partial<FakeState> = {}, options: { plist?: boolean; timeoutMs?: number; executable?: string } = {}) {
  const home = fs.mkdtempSync(path.join(tmpdir(), "launchd-"));
  dirs.push(home);
  const stateFile = path.join(home, "state.json");
  fs.writeFileSync(stateFile, JSON.stringify({ session: true, loaded: false, running: false, disabled: false, ...initial }));
  process.env["FAKE_LAUNCHCTL_STATE"] = stateFile;
  const plist = path.join(home, "Library", "LaunchAgents", "local.bridge-tools.plist");
  if (options.plist) {
    fs.mkdirSync(path.dirname(plist), { recursive: true });
    fs.writeFileSync(plist, "x");
  }
  const clock = new ControllableClock();
  const started = clock.now().getTime();
  const scheduler = new LaunchdTaskScheduler({
    uid: 501,
    home,
    files: new NodeInstallFiles(),
    sleeper: new FakeSleeper(clock),
    executable: options.executable ?? process.execPath,
    prefixArgs: [FAKE],
    timeoutMs: options.timeoutMs ?? 10_000,
  });
  const state = () => JSON.parse(fs.readFileSync(stateFile, "utf8")) as FakeState;
  return {
    scheduler,
    plist,
    state,
    slept: () => clock.now().getTime() - started,
    /** Các lệnh đã gọi, bỏ `print`/`print-disabled`. */
    actions: () => (state().calls ?? []).filter((c) => !c[0]!.startsWith("print")).map((c) => c.join(" ")),
  };
}
const definition = launchAgentDefinition({ installRoot: "/Users/an/bridge-tools", nodePath: "/usr/local/bin/node" });

describe("đọc đầu ra launchctl", () => {
  const text = "gui/501/x = {\n\tstate = running\n\tsub = {\n\t\tpid = 999\n\t\tlast exit code = 7\n\t}\n\tpid = 42\n\tlast exit code = 78: EX_CONFIG\n\tresource = {\n\t\tpid = 1\n\t}\n}\n";
  it("pid và last exit code chỉ ở mức ngoài cùng", () => {
    expect(parseLaunchctlPrint(text)).toEqual({ pid: 42, lastExitCode: 78 });
    expect(parseLaunchctlPrint("a = {\n\tsub = {\n\t\tpid = 9\n\t}\n}")).toEqual({ pid: null, lastExitCode: null });
  });
  it("mã thoát không phải số, hoặc đầu ra lạ -> không biết", () => {
    expect(parseLaunchctlPrint("a = {\n\tlast exit code = (never exited)\n}").lastExitCode).toBeNull();
    expect(parseLaunchctlPrint("định dạng khác")).toEqual({ pid: null, lastExitCode: null });
  });
  it("print-disabled: cả hai dạng", () => {
    expect(isLabelDisabled('"local.bridge-tools" => disabled', "local.bridge-tools")).toBe(true);
    expect(isLabelDisabled('"local.bridge-tools" => true', "local.bridge-tools")).toBe(true);
    expect(isLabelDisabled('"local.bridge-tools" => enabled\n"other" => true', "local.bridge-tools")).toBe(false);
    expect(isLabelDisabled('"localXbridge-tools" => true', "local.bridge-tools")).toBe(false);
  });
});

describe("LaunchdTaskScheduler: preflight và query", () => {
  it("preflight: có phiên -> null; không -> no_gui_session", async () => {
    expect(await setup().scheduler.preflight()).toBeNull();
    const s = setup({ session: false });
    expect(await s.scheduler.preflight()).toBe("no_gui_session");
    expect(s.state().calls).toEqual([["print", D]]);
  });
  it("không có launchctl hoặc treo: mã ngắn", async () => {
    expect(await setup({}, { executable: "/khong/co/launchctl" }).scheduler.preflight()).toBe("launchctl_not_found");
    await expect(setup({ mode: "hang" }, { timeoutMs: 300 }).scheduler.query(TASK_NAME)).rejects.toMatchObject({ code: "launchctl_timeout" });
  });

  it.each<[string, Partial<FakeState>, boolean, object]>([
    ["chưa cài", {}, false, { state: "missing", lastRunAt: null, lastResult: null }],
    ["đang chạy", { loaded: true, running: true }, true, { state: "running", lastRunAt: null, lastResult: null, lastRunUnknown: true }],
    ["nạp, đã thoát", { loaded: true, lastExit: 78 }, true, { state: "ready", lastRunAt: null, lastResult: 78, lastRunUnknown: true }],
    ["có plist, chưa nạp", {}, true, { state: "ready", lastRunAt: null, lastResult: null, lastRunUnknown: true }],
    ["bị tắt", { disabled: true }, true, { state: "disabled", lastRunAt: null, lastResult: null, lastRunUnknown: true }],
    ["bị tắt, dạng true", { disabled: true, disabledValue: "true", loaded: true }, false, { state: "disabled", lastRunAt: null, lastResult: null, lastRunUnknown: true }],
    ["cờ tắt còn sót, chưa cài", { disabled: true }, false, { state: "missing", lastRunAt: null, lastResult: null }],
    ["print-disabled lỗi", { disabled: true, fail: { "print-disabled": 1 } }, true, { state: "ready", lastRunAt: null, lastResult: null, lastRunUnknown: true }],
  ])("query: %s", async (_n, initial, plist, expected) => {
    expect(await setup(initial, { plist }).scheduler.query(TASK_NAME)).toEqual(expected);
  });
});

describe("LaunchdTaskScheduler: register", () => {
  it("ghi plist 0644, enable rồi bootstrap; RunAtLoad chạy ngay", async () => {
    const s = setup({ runAtLoad: true, disabled: true });
    await s.scheduler.register(definition);
    expect(fs.readFileSync(s.plist, "utf8")).toContain("<string>/Users/an/bridge-tools/launcher.mjs</string>");
    expect(fs.statSync(s.plist).mode & 0o777).toBe(0o644);
    expect(s.actions()).toEqual([`enable ${S}`, `bootstrap ${D} ${s.plist}`]);
    expect(s.state()).toMatchObject({ loaded: true, running: true, disabled: false });
  });
  it("đã nạp: bootout trước, chờ gỡ xong", async () => {
    const s = setup({ loaded: true, lingerPrints: 3 }, { plist: true });
    await s.scheduler.register(definition);
    expect(s.actions()).toEqual([`bootout ${S}`, `enable ${S}`, `bootstrap ${D} ${s.plist}`]);
    expect(s.slept()).toBeGreaterThan(0);
  });
  it("bootout không gỡ được sau 5 giây: bootout_<n>, không bootstrap", async () => {
    const s = setup({ loaded: true, fail: { bootout: 36 } }, { plist: true });
    await expect(s.scheduler.register(definition)).rejects.toMatchObject({ code: "bootout_36" });
    expect(s.slept()).toBe(5_000);
    expect(s.actions()).toEqual([`bootout ${S}`]);
  });
  it("bootstrap lỗi: bootstrap_<n>; app vẫn chạy thì coi là được; mất phiên thì no_gui_session", async () => {
    await expect(setup({ fail: { bootstrap: 5 } }).scheduler.register(definition)).rejects.toMatchObject({ code: "bootstrap_5" });
    await setup({ fail: { bootstrap: 37 }, failEffect: ["bootstrap"], runAtLoad: true }).scheduler.register(definition);
    await expect(setup({ session: false }).scheduler.register(definition)).rejects.toMatchObject({ code: "no_gui_session" });
  });
  it("bootstrap lỗi: xoá plist vừa ghi để cài lại được; plist có từ trước thì giữ", async () => {
    const s = setup({ fail: { bootstrap: 5 } });
    await expect(s.scheduler.register(definition)).rejects.toMatchObject({ code: "bootstrap_5" });
    expect(fs.existsSync(s.plist)).toBe(false);
    expect((await s.scheduler.query(TASK_NAME)).state).toBe("missing");
    const t = setup({ fail: { bootstrap: 5 } }, { plist: true });
    await expect(t.scheduler.register(definition)).rejects.toMatchObject({ code: "bootstrap_5" });
    expect(fs.existsSync(t.plist)).toBe(true);
  });
  it("không ghi được plist: plist_write; định nghĩa Windows: bad_definition", async () => {
    const s = setup();
    fs.mkdirSync(s.plist, { recursive: true });
    await expect(s.scheduler.register(definition)).rejects.toMatchObject({ code: "plist_write" });
    await expect(s.scheduler.register(taskDefinition({ installRoot: "C:\\x", nodePath: "n", user: "u" }))).rejects.toMatchObject({ code: "bad_definition" });
    expect(s.actions()).toEqual([]);
  });
});

describe("LaunchdTaskScheduler: run", () => {
  it("đang chạy: không làm gì", async () => {
    const s = setup({ loaded: true, running: true }, { plist: true });
    await s.scheduler.run(TASK_NAME);
    expect(s.actions()).toEqual([]);
  });
  it("nạp mà chưa chạy: kickstart", async () => {
    const s = setup({ loaded: true }, { plist: true });
    await s.scheduler.run(TASK_NAME);
    expect(s.actions()).toEqual([`kickstart ${S}`]);
    expect(s.state().running).toBe(true);
  });
  it("chưa nạp: bootstrap; RunAtLoad đã chạy thì không kickstart", async () => {
    const s = setup({ runAtLoad: true }, { plist: true });
    await s.scheduler.run(TASK_NAME);
    expect(s.actions()).toEqual([`bootstrap ${D} ${s.plist}`]);
    const t = setup({}, { plist: true });
    await t.scheduler.run(TASK_NAME);
    expect(t.actions()).toEqual([`bootstrap ${D} ${t.plist}`, `kickstart ${S}`]);
  });
  it("lệnh báo lỗi nhưng job đang chạy thì coi là được", async () => {
    const s = setup({ loaded: true, fail: { kickstart: 37 }, failEffect: ["kickstart"] }, { plist: true });
    await s.scheduler.run(TASK_NAME);
    await setup({ fail: { bootstrap: 37 }, failEffect: ["bootstrap"], runAtLoad: true }, { plist: true }).scheduler.run(TASK_NAME);
  });
  it("kickstart báo lỗi mà pid hiện chậm: chờ tối đa 2 giây", async () => {
    const s = setup({ loaded: true, fail: { kickstart: 37 }, failEffect: ["kickstart"], hiddenPrints: 3 }, { plist: true });
    await s.scheduler.run(TASK_NAME);
    expect(s.slept()).toBe(400);
    const t = setup({ loaded: true, fail: { kickstart: 1 } }, { plist: true });
    await expect(t.scheduler.run(TASK_NAME)).rejects.toMatchObject({ code: "kickstart_1" });
    expect(t.slept()).toBe(2_000);
  });
  it("lỗi thật: bootstrap_<n>, kickstart_<n>, no_gui_session", async () => {
    await expect(setup({ fail: { bootstrap: 5 } }, { plist: true }).scheduler.run(TASK_NAME)).rejects.toMatchObject({ code: "bootstrap_5" });
    await expect(setup({ loaded: true, fail: { kickstart: 1 } }, { plist: true }).scheduler.run(TASK_NAME)).rejects.toMatchObject({ code: "kickstart_1" });
    await expect(setup({ session: false }, { plist: true }).scheduler.run(TASK_NAME)).rejects.toMatchObject({ code: "no_gui_session" });
  });
});

describe("LaunchdTaskScheduler: end và unregister", () => {
  it("end: kill SIGKILL, job vẫn nạp; gọi lại không lỗi", async () => {
    const s = setup({ loaded: true, running: true }, { plist: true });
    await s.scheduler.end(TASK_NAME);
    await s.scheduler.end(TASK_NAME);
    expect(s.actions()).toEqual([`kill SIGKILL ${S}`, `kill SIGKILL ${S}`]);
    expect(s.state()).toMatchObject({ loaded: true, running: false });
    await setup().scheduler.end(TASK_NAME);
  });
  it("end: chờ tới khi launchd hết thấy pid, nên run ngay sau đó thật sự chạy lại (182)", async () => {
    const s = setup({ loaded: true, running: true, exitPrints: 3 }, { plist: true });
    await s.scheduler.end(TASK_NAME);
    expect(s.slept()).toBe(600);
    await s.scheduler.run(TASK_NAME);
    expect(s.actions()).toEqual([`kill SIGKILL ${S}`, `kickstart ${S}`]);
  });
  it("end: pid không biến mất thì thôi chờ sau 2 giây, không ném", async () => {
    const s = setup({ loaded: true, running: true, exitPrints: 1000 }, { plist: true });
    await s.scheduler.end(TASK_NAME);
    expect(s.slept()).toBe(2_000);
  });
  it("end: kill được mà print hỏng thì không ném, để stop còn dọn process con", async () => {
    const calls: string[] = [];
    const scheduler = new LaunchdTaskScheduler({
      uid: 501,
      home: "/Users/an",
      files: new NodeInstallFiles(),
      sleeper: new FakeSleeper(new ControllableClock()),
      run: async (_exe, args) => {
        calls.push(args[0]!);
        return args[0] === "kill" ? { code: 0, stdout: "", stderr: "" } : { code: null, stdout: "", stderr: "", failure: "timeout" };
      },
    });
    await scheduler.end(TASK_NAME);
    expect(calls).toEqual(["kill", "print"]);
  });
  it("end: lỗi mà vẫn chạy -> kill_<n>", async () => {
    await expect(setup({ loaded: true, running: true, fail: { kill: 1 } }).scheduler.end(TASK_NAME)).rejects.toMatchObject({ code: "kill_1" });
  });
  it("unregister: bootout, chờ, xoá plist; gọi lại không lỗi", async () => {
    const s = setup({ loaded: true, running: true, lingerPrints: 2 }, { plist: true });
    await s.scheduler.unregister(TASK_NAME);
    await s.scheduler.unregister(TASK_NAME);
    expect(s.actions()).toEqual([`bootout ${S}`]);
    expect(fs.existsSync(s.plist)).toBe(false);
  });
  it("unregister: chưa nạp chỉ xoá plist; còn nạp thì ném và giữ plist", async () => {
    const s = setup({}, { plist: true });
    await s.scheduler.unregister(TASK_NAME);
    expect([s.actions(), fs.existsSync(s.plist)]).toEqual([[], false]);
    const t = setup({ loaded: true, fail: { bootout: 9 } }, { plist: true });
    await expect(t.scheduler.unregister(TASK_NAME)).rejects.toMatchObject({ code: "bootout_9" });
    expect(fs.existsSync(t.plist)).toBe(true);
  });
});
