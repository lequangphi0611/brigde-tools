import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AI_CHECK_CRED, seedAiStore } from "./testing/seed-ai-store.ts";

// Spawn đúng lệnh người dùng gõ (`pnpm -s ai-check`) từ một thư mục ngoài apps/app. Không ra mạng: ca gateway duy nhất trỏ tới
// một cổng loopback vừa đóng (kết nối bị từ chối ngay).
const REPO = fileURLToPath(new URL("../../../../../", import.meta.url));
const base = path.join(REPO, "node_modules", ".cache");
mkdirSync(base, { recursive: true });
const root = mkdtempSync(path.join(base, "ghit-ai-check-process-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
let dataDir: string;
beforeEach(() => {
  dataDir = path.join(root, `d-${++n}`);
  mkdirSync(dataDir, { recursive: true });
});

const PROXY_VARS = /^(https?_proxy|no_proxy|all_proxy|node_use_env_proxy)$/i;
function run(args: string[] = []) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !PROXY_VARS.test(k)));
  const r = spawnSync("pnpm", ["-s", "ai-check", ...args], {
    cwd: root,
    env: { ...env, APP_DATA_DIR: dataDir },
    encoding: "utf8",
    shell: process.platform === "win32",
    timeout: 60_000,
  });
  for (const s of [AI_CHECK_CRED.token, "0123456789abcdef", AI_CHECK_CRED.baseUrl, "litellm.corp-test.local", AI_CHECK_CRED.model, "WXYZ", dataDir, "127.0.0.1"]) {
    expect(r.stdout, `stdout không chứa ${s}`).not.toContain(s);
    expect(r.stderr, `stderr không chứa ${s}`).not.toContain(s);
  }
  return { code: r.status, lines: r.stdout.split("\n").filter(Boolean), err: r.stderr };
}

async function closedLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe("pnpm -s ai-check (072, AC-15)", () => {
  it("tham số lạ → exit 2", () => {
    const r = run(["--wat"]);
    expect(r.code).toBe(2);
    expect(r.lines).toEqual(["ai-check FAIL bad_args"]);
  });

  it("không có app.db → storage:db_missing, exit 1, không tạo app.db", () => {
    const r = run();
    expect(r.code).toBe(1);
    expect(r.lines).toEqual(["ai-check FAIL storage:db_missing data=APP_DATA_DIR"]);
    expect(readdirSync(dataDir)).toEqual([]);
  });

  it("chưa cấu hình → SKIP, exit 0", () => {
    seedAiStore(dataDir, { baseUrl: null, key: false });
    const r = run();
    expect(r.code).toBe(0);
    expect(r.lines[0]).toMatch(/^ai-check SKIP provider=claude-cli api=not_configured reason=base_url_not_set /);
  });

  it("khoá chủ mất → base_url_needs_reentry, exit 1, không tạo khoá chủ; app.db không đổi", () => {
    seedAiStore(dataDir, { provider: "anthropic-api" });
    rmSync(path.join(dataDir, "secrets"), { recursive: true, force: true });
    const db = path.join(dataDir, "app.db");
    const before = statSync(db);
    const r = run();
    expect(r.code).toBe(1);
    expect(r.lines[0]).toMatch(/^ai-check FAIL provider=anthropic-api api=not_configured reason=base_url_needs_reentry /);
    expect(existsSync(path.join(dataDir, "secrets"))).toBe(false);
    const after = statSync(db);
    expect([after.mtimeMs, after.size]).toEqual([before.mtimeMs, before.size]);
  });

  it("gateway không tới được (cổng loopback đóng) → unreachable network=refused cause=ECONNREFUSED + hint, exit 1", async () => {
    const port = await closedLoopbackPort();
    seedAiStore(dataDir, { baseUrl: `https://127.0.0.1:${port}` });
    const r = run();
    expect(r.code).toBe(1);
    expect(r.lines[0]).toMatch(/^ai-check FAIL provider=claude-cli api=unreachable network=refused cause=ECONNREFUSED ms=\d+ hash=[0-9a-f]{8} /);
    expect(r.lines[1]).toMatch(/^ai-check hint /);
  });
});
