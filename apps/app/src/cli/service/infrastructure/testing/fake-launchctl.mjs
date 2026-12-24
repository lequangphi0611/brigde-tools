#!/usr/bin/env node
// Thay /bin/launchctl trong test: `node <file này> <lệnh> <đối số…>`, có trạng thái trong file JSON ở FAKE_LAUNCHCTL_STATE:
// { session, loaded, running, disabled, pid, lastExit, runAtLoad, disabledValue, fail: {<lệnh>: mã}, failEffect: [<lệnh> vẫn có tác dụng dù báo lỗi],
//   lingerPrints (số lần print còn thấy job sau bootout), mode ("hang"), calls: [[...argv]] }.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const file = process.env.FAKE_LAUNCHCTL_STATE;
const state = JSON.parse(readFileSync(file, "utf8"));
// Test khởi tạo `running: true` không cần tự đặt pid.
if (state.running) state.pid ??= 100;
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
  state.pid = (state.pid ?? 100) + 1;
};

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
  done(
    0,
    `${target} = {\n\tactive count = 1\n\ttype = LaunchAgent\n\tstate = ${state.running ? "running" : "not running"}\n\targuments = {\n\t\t/usr/local/bin/node\n\t}\n` +
      (state.running ? `\tpid = ${state.pid}\n` : "") +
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
    state.running = false;
    state.lastExit = 9;
  }
  exit();
} else if (command === "bootout") {
  if (!state.loaded) done(forced ?? 3);
  if (effective) {
    state.running = false;
    if (!(state.lingerPrints > 0)) state.loaded = false;
  }
  exit();
} else done(64);
