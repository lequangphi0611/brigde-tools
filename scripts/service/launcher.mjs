// Launcher của chạy nền (020a, ADR-0026). Node thuần, không dependency. Chép vào <installRoot>\launcher.mjs lúc cài.
// Task Scheduler (macOS: LaunchAgent, 179) chỉ gọi file này; mọi logic (đọc current.txt, đặt env, ghi service.log, spawn app) nằm ở đây
// để thay launcher không cần đăng ký lại task. Thoát cùng mã của app; lỗi của chính launcher: mã 3.
import { spawn as nodeSpawn } from "node:child_process";
import * as nodeFs from "node:fs";
import { homedir as osHomedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LAUNCHER_FAIL_EXIT = 3;
export const MAX_LOG_BYTES = 1024 * 1024;
const RELEASE_ID = /^\d{8}-\d{6}$/;

function readTextOrNull(fs, file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function parseServiceJson(text) {
  if (text === null) return null;
  let raw;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { port, nodePath, env } = raw;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (typeof nodePath !== "string" || nodePath === "") return null;
  if (typeof env !== "object" || env === null || Array.isArray(env)) return null;
  if (!Object.values(env).every((v) => typeof v === "string")) return null;
  return { port, nodePath, env };
}

/**
 * @param {{ installRoot: string, env: Record<string, string | undefined>, now?: () => Date, homedir?: string, platform?: string, spawn?: typeof nodeSpawn, fs?: typeof nodeFs }} options
 * @returns {Promise<number>} mã thoát của launcher
 */
export async function runLauncher(options) {
  const fs = options.fs ?? nodeFs;
  const spawn = options.spawn ?? nodeSpawn;
  const now = options.now ?? (() => new Date());
  const root = options.installRoot;
  const logDir = path.join(root, "logs");
  const logFile = path.join(logDir, "service.log");

  const write = (text) => fs.appendFileSync(logFile, text);
  const line = (text) => write(`${now().toISOString()} [launcher] ${text}\n`);
  const fail = (code) => {
    line(`FAIL ${code}`);
    return LAUNCHER_FAIL_EXIT;
  };

  fs.mkdirSync(logDir, { recursive: true });
  try {
    if (fs.statSync(logFile).size > MAX_LOG_BYTES) {
      fs.rmSync(`${logFile}.1`, { force: true });
      fs.renameSync(logFile, `${logFile}.1`);
    }
  } catch {
    // chưa có file log: không cần cắt
  }
  line("START");

  const service = parseServiceJson(readTextOrNull(fs, path.join(root, "service.json")));
  if (!service) return fail("service_config");

  const currentText = readTextOrNull(fs, path.join(root, "current.txt"));
  if (currentText === null) return fail("current_missing");
  const id = (currentText.replace(/^﻿/, "").split(/\r?\n/)[0] ?? "").trim();
  if (!RELEASE_ID.test(id)) return fail("release_invalid");

  const release = path.join(root, "releases", id);
  const appDir = path.join(release, "apps", "app");
  const mainTs = path.join(appDir, "src", "main.ts");
  if (!fs.existsSync(release)) return fail("release_missing");
  if (!fs.existsSync(path.join(appDir, "web", "dist", "index.html")) || !fs.existsSync(mainTs)) return fail("build_missing");

  // Task chạy từ Task Scheduler đôi khi thiếu APPDATA/LOCALAPPDATA (ảnh hưởng gh, dataDir mặc định): bù từ thư mục home. macOS không có hai biến này.
  const home = options.homedir ?? osHomedir();
  const base = { ...options.env };
  if ((options.platform ?? process.platform) !== "darwin") {
    if (!base["APPDATA"]) base["APPDATA"] = path.win32.join(home, "AppData", "Roaming");
    if (!base["LOCALAPPDATA"]) base["LOCALAPPDATA"] = path.win32.join(home, "AppData", "Local");
  }
  const env = { ...base, ...service.env, PORT: String(service.port) };
  let child;
  try {
    child = spawn(service.nodePath, ["--import", "tsx", mainTs], { cwd: appDir, env, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  } catch {
    return fail("spawn_failed");
  }
  line(`START release=${id} port=${service.port}`);

  return await new Promise((resolve) => {
    let settled = false;
    const done = (code) => {
      if (settled) return;
      settled = true;
      resolve(code);
    };
    child.stderr?.on("data", (chunk) => {
      try {
        write(chunk);
      } catch {
        // đĩa lỗi: không để launcher chết vì log
      }
    });
    child.on("error", () => done(fail("spawn_failed")));
    child.on("close", (code) => {
      const exit = typeof code === "number" ? code : 1;
      line(`EXIT code=${exit}`);
      done(exit);
    });
  });
}

/** Điểm vào so bằng realpath, không phân biệt hoa/thường trên Windows (đường dẫn Windows không phân biệt hoa/thường; junction/symlink). */
export function isEntryPoint(metaUrl, argv1, platform = process.platform, realpath = nodeFs.realpathSync) {
  if (argv1 === undefined) return false;
  const real = (p) => {
    try {
      return realpath(p);
    } catch {
      return path.resolve(p);
    }
  };
  const norm = (p) => (platform === "win32" ? p.toLowerCase() : p);
  return norm(real(fileURLToPath(metaUrl))) === norm(real(path.resolve(argv1)));
}

if (isEntryPoint(import.meta.url, process.argv[1])) {
  const installRoot = path.dirname(fileURLToPath(import.meta.url));
  runLauncher({ installRoot, env: process.env }).then(
    (code) => process.exit(code),
    () => process.exit(LAUNCHER_FAIL_EXIT),
  );
}
