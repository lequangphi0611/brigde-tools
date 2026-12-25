#!/usr/bin/env node
// Thay /bin/launchctl trong test: `node <file này> <lệnh> <đối số…>`, có trạng thái trong file JSON ở FAKE_LAUNCHCTL_STATE:
// { session, loaded, running, disabled, pid, lastExit, runAtLoad, disabledValue, fail: {<lệnh>: mã}, failEffect: [<lệnh> vẫn có tác dụng dù báo lỗi],
//   exitPrints (số lần print còn thấy pid sau kill), hiddenPrints (số lần print chưa thấy pid), lingerPrints (số lần print còn thấy job sau bootout), mode ("hang"), calls: [[...argv]],
//   spawn: true = chạy thật ProgramArguments của plist (biến môi trường tối thiểu như launchd), khi đó running/pid theo process thật }.
import { spawn } from "node:child_process";
import { existsSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const file = process.env.FAKE_LAUNCHCTL_STATE;
const state = JSON.parse(readFileSync(file, "utf8"));
// Test khởi tạo `running: true` không cần tự đặt pid.
if (state.running) state.pid ??= 100;
if (state.spawn) state.running = Boolean(state.pid) && alive(state.pid);
const argv = process.argv.slice(2);
const [command, ...args] = argv;
(state.calls ??= []).push(argv);

const done = (code, stdout = "") => {
  writeFileSync(file, JSON.stringify(state));
  if (stdout) process.stdout.write(stdout);
  process.exit(code);
};
const forced = state.fail?.[command];
const effective = !forced || state.failEffect?.includes(command);
const exit = (code = 0) => done(forced ?? code);
const start = () => {
  state.running = true;
  state.pid = state.spawn ? spawnJob() : (state.pid ?? 100) + 1;
};
function spawnJob() {
  const plist = readFileSync(state.plist, "utf8");
  const text = (v) => v.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const value = (key) => text(new RegExp(`<key>${key}</key>\\s*<string>(.*?)</string>`).exec(plist)[1]);
  const program = [.../<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist)[1].matchAll(/<string>(.*?)<\/string>/g)].map((m) => text(m[1]));
  const child = spawn(program[0], program.slice(1), {
    cwd: value("WorkingDirectory"),
    detached: true,
    env: { HOME: homedir(), PATH: "/usr/bin:/bin:/usr/sbin:/sbin" },
    stdio: ["ignore", "ignore", openSync(value("StandardErrorPath"), "a")],
  });
  child.unref();
  return child.pid;
}
/** launchd.plist(5): job chết thì launchd dừng nốt process cùng nhóm (SIGTERM). */
function killJob() {
  process.kill(state.pid, "SIGKILL");
  try {
    process.kill(-state.pid, "SIGTERM");
  } catch {
    // nhóm không còn ai
  }
}
/** Zombie tính là đã chết: trong container, process mồ côi có thể không được thu. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return process.platform !== "linux" || !/^\d+ \(.*\) Z/s.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
  } catch {
    return false;
  }
}

if (state.mode === "hang") setInterval(() => {}, 1000);
else if (command === "print") {
  const target = args[0];
  if (forced) done(forced);
  if (!state.session) done(125);
  if (/^gui\/\d+$/.test(target)) done(0, `${target} = {\n\ttype = login\n}\n`);
  if (!state.loaded) done(113);
  if (state.lingerPrints > 0) {
    state.lingerPrints -= 1;
    if (state.lingerPrints === 0) state.loaded = false;
  }
  const hidden = state.hiddenPrints > 0;
  if (hidden) state.hiddenPrints -= 1;
  const exiting = !state.running && state.exiting > 0;
  if (exiting) state.exiting -= 1;
  const running = (state.running && !hidden) || exiting;
  done(
    0,
    `${target} = {\n\tactive count = 1\n\ttype = LaunchAgent\n\tstate = ${running ? "running" : "not running"}\n\targuments = {\n\t\t/usr/local/bin/node\n\t}\n` +
      (running ? `\tpid = ${state.pid}\n` : "") +
      `\tlast exit code = ${state.lastExit ?? "(never exited)"}\n\tendpoints = {\n\t\tstate = active\n\t\tpid = 1\n\t}\n}\n`,
  );
} else if (command === "print-disabled") {
  if (forced || !state.session) done(forced ?? 125);
  done(0, `disabled services = {\n\t"com.apple.other" => disabled\n\t"local.bridge-tools" => ${state.disabled ? (state.disabledValue ?? "disabled") : "enabled"}\n}\n`);
} else if (command === "enable") {
  if (effective) state.disabled = false;
  exit();
} else if (command === "bootstrap") {
  if (!state.session) done(125);
  if (effective && (state.loaded || state.disabled || !existsSync(args[1]))) done(forced ?? 5);
  if (effective) {
    state.loaded = true;
    state.plist = args[1];
    if (state.runAtLoad) start();
  }
  exit();
} else if (command === "kickstart") {
  if (!state.loaded) done(forced ?? 113);
  if (effective && !state.running) start();
  exit();
} else if (command === "kill") {
  if (!state.loaded || (!state.running && effective)) done(forced ?? 3);
  if (effective) {
    if (state.spawn) killJob();
    state.running = false;
    state.exiting = state.exitPrints;
    state.lastExit = 9;
  }
  exit();
} else if (command === "bootout") {
  if (!state.loaded) done(forced ?? 3);
  if (effective) {
    if (state.spawn && state.running) killJob();
    state.running = false;
    if (!(state.lingerPrints > 0)) state.loaded = false;
  }
  exit();
} else done(64);
