import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { parseAiCheckArgs, runAiCheck, type AiCheckDeps } from "./run-ai-check.ts";
import { AI_CHECK_CRED, seedAiStore } from "./testing/seed-ai-store.ts";

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const HOST = "litellm.corp-test.local";
const FINGERPRINT = createHash("sha256").update(AI_CHECK_CRED.baseUrl).digest("hex").slice(0, 8);
const SECRETS = [AI_CHECK_CRED.token, "0123456789abcdef", AI_CHECK_CRED.baseUrl, HOST, AI_CHECK_CRED.model, "WXYZ"];

const root = mkdtempSync(path.join(tmpdir(), "ghit-ai-check-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
let dataDir: string;
beforeEach(() => {
  dataDir = path.join(root, `d-${++n}`);
  mkdirSync(dataDir, { recursive: true });
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function recordingFetch(respond: () => Response) {
  const sent: string[] = [];
  const fetch: Fetch = async (input) => {
    sent.push(String(input));
    return respond();
  };
  return { sent, fetch };
}
const netError = (code: string) => () => {
  throw new TypeError(`fetch failed ${HOST}`, { cause: Object.assign(new Error(`${code} ${HOST}`), { code }) });
};

async function run(over: Partial<AiCheckDeps> = {}) {
  let out = "";
  let err = "";
  const code = await runAiCheck({
    argv: [],
    env: { APP_DATA_DIR: dataDir },
    platform: process.platform,
    homedir: root,
    execArgv: [],
    stdout: { write: (c) => void (out += c) },
    stderr: { write: (c) => void (err += c) },
    monotonicMs: () => 0,
    // Mặc định: fetch ném (không bao giờ ra mạng thật trong test); ca cần gateway tự tiêm.
    fetch: async () => {
      throw new Error("không được gọi mạng trong test");
    },
    ...over,
  });
  for (const s of [...SECRETS, dataDir]) {
    expect(out, `stdout không chứa ${s}`).not.toContain(s);
    expect(err, `stderr không chứa ${s}`).not.toContain(s);
  }
  return { code, out, err, lines: out.split("\n").filter(Boolean) };
}

const stat = (f: string) => {
  const s = statSync(f);
  return { mtimeMs: s.mtimeMs, size: s.size };
};

describe("parseAiCheckArgs", () => {
  it("--data-dir tuyệt đối, --help; tham số lạ / tương đối / thiếu giá trị → sai", () => {
    expect(parseAiCheckArgs([], "linux")).toEqual({ ok: true, help: false });
    expect(parseAiCheckArgs(["--data-dir", "/srv/data"], "linux")).toEqual({ ok: true, help: false, dataDir: "/srv/data" });
    expect(parseAiCheckArgs(["--help"], "linux")).toEqual({ ok: true, help: true });
    expect(parseAiCheckArgs(["--data-dir", "rel"], "linux")).toEqual({ ok: false });
    expect(parseAiCheckArgs(["--data-dir"], "linux")).toEqual({ ok: false });
    expect(parseAiCheckArgs(["--model", "x"], "linux")).toEqual({ ok: false });
    expect(parseAiCheckArgs(["--data-dir", "C:\\d", "--data-dir", "C:\\e"], "win32")).toEqual({ ok: false });
  });
});

describe("runAiCheck (072, AC-15)", () => {
  it("chưa có base URL → SKIP provider=claude-cli api=not_configured reason=base_url_not_set, exit 0, fetch 0 lần", async () => {
    seedAiStore(dataDir, { baseUrl: null, key: false });
    const f = recordingFetch(() => json(200, { data: [] }));
    const r = await run({ fetch: f.fetch });
    expect(r.code).toBe(0);
    expect(r.lines).toEqual(["ai-check SKIP provider=claude-cli api=not_configured reason=base_url_not_set ms=0 hash=- tlsEnv=none proxyEnv=none systemCa=no data=APP_DATA_DIR"]);
    expect(f.sent).toHaveLength(0);
  });

  it("có base URL, chưa có key → SKIP reason=key_not_set kèm hash", async () => {
    seedAiStore(dataDir, { key: false });
    const r = await run({ fetch: recordingFetch(() => json(200, { data: [] })).fetch });
    expect(r.code).toBe(0);
    expect(r.lines[0]).toMatch(new RegExp(`^ai-check SKIP provider=claude-cli api=not_configured reason=key_not_set ms=0 hash=${FINGERPRINT} `));
  });

  it("đủ cấu hình, provider claude-cli, 200 có model → OK listed=yes models=1, gọi <baseUrl>/v1/models; app.db không đổi", async () => {
    seedAiStore(dataDir);
    const db = path.join(dataDir, "app.db");
    const before = stat(db);
    const f = recordingFetch(() => json(200, { object: "list", data: [{ id: AI_CHECK_CRED.model, type: "model" }] }));
    const r = await run({ fetch: f.fetch });
    expect(r.code).toBe(0);
    expect(r.lines).toEqual([`ai-check OK provider=claude-cli api=ok listed=yes models=1 ms=0 hash=${FINGERPRINT} tlsEnv=none proxyEnv=none systemCa=no data=APP_DATA_DIR`]);
    expect(f.sent).toEqual([`${AI_CHECK_CRED.baseUrl}/v1/models`]);
    expect(stat(db)).toEqual(before);
    // Chỉ đọc: không file mới ngoài tệp phụ WAL của SQLite (mở chỉ đọc không xoá được chúng), không khoá chủ mới.
    expect(readdirSync(dataDir).filter((f) => !/^app\.db-(wal|shm)$/.test(f)).sort()).toEqual(["app.db", "secrets"]);
    expect(readdirSync(path.join(dataDir, "secrets"))).toEqual(["ai-master.key"]);
  });

  it("provider anthropic-api được in đúng", async () => {
    seedAiStore(dataDir, { provider: "anthropic-api" });
    const r = await run({ fetch: recordingFetch(() => json(200, { data: [{ id: AI_CHECK_CRED.model }] })).fetch });
    expect(r.lines[0]).toMatch(/^ai-check OK provider=anthropic-api api=ok /);
  });

  it("model không có trong danh sách → WARN listed=no, exit 0", async () => {
    seedAiStore(dataDir);
    const r = await run({ fetch: recordingFetch(() => json(200, { data: [{ id: "other" }, { id: "x" }] })).fetch });
    expect(r.code).toBe(0);
    expect(r.lines[0]).toMatch(/^ai-check WARN provider=claude-cli api=ok listed=no models=2 /);
  });

  it("401 → FAIL api=key_rejected status=401, exit 1, không dòng hint", async () => {
    seedAiStore(dataDir);
    const r = await run({ fetch: recordingFetch(() => json(401, { error: { message: `bad ${AI_CHECK_CRED.token}` } })).fetch });
    expect(r.code).toBe(1);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatch(/^ai-check FAIL provider=claude-cli api=key_rejected status=401 ms=0 /);
  });

  it("lỗi mạng SELF_SIGNED_CERT_IN_CHAIN → unreachable network=tls_untrusted cause=… + hint NODE_EXTRA_CA_CERTS, exit 1", async () => {
    seedAiStore(dataDir);
    const r = await run({ fetch: recordingFetch(netError("SELF_SIGNED_CERT_IN_CHAIN")).fetch });
    expect(r.code).toBe(1);
    expect(r.lines[0]).toMatch(/^ai-check FAIL provider=claude-cli api=unreachable network=tls_untrusted cause=SELF_SIGNED_CERT_IN_CHAIN ms=0 /);
    expect(r.lines[1]).toMatch(/^ai-check hint .*NODE_EXTRA_CA_CERTS/);
    expect(r.lines).toHaveLength(2);
  });

  it("khoá chủ mất → FAIL api=not_configured reason=base_url_needs_reentry, exit 1, không gọi gateway, KHÔNG tạo khoá chủ mới", async () => {
    seedAiStore(dataDir);
    const secrets = path.join(dataDir, "secrets");
    rmSync(secrets, { recursive: true, force: true });
    const f = recordingFetch(() => json(200, { data: [] }));
    const r = await run({ fetch: f.fetch });
    expect(r.code).toBe(1);
    expect(r.lines[0]).toMatch(/^ai-check FAIL provider=claude-cli api=not_configured reason=base_url_needs_reentry ms=0 hash=- /);
    expect(f.sent).toHaveLength(0);
    expect(existsSync(secrets)).toBe(false);
  });

  it("không có app.db → FAIL storage:db_missing, exit 1, không tạo app.db", async () => {
    const r = await run();
    expect(r.code).toBe(1);
    expect(r.lines).toEqual(["ai-check FAIL storage:db_missing data=APP_DATA_DIR"]);
    expect(readdirSync(dataDir)).toEqual([]);
  });

  it("DB mới hơn code → storage:schema_too_new", async () => {
    seedAiStore(dataDir);
    const r = await run({ latestMigration: 18 });
    expect(r.lines[0]).toBe("ai-check FAIL storage:schema_too_new data=APP_DATA_DIR");
    expect(r.code).toBe(1);
  });

  it("--data-dir → data=arg; env CA/proxy → chỉ tên biến", async () => {
    seedAiStore(dataDir);
    const r = await run({
      argv: ["--data-dir", dataDir],
      env: { NODE_EXTRA_CA_CERTS: "/etc/corp-ca.pem", HTTPS_PROXY: "http://proxy.corp-test.local:8080" },
      fetch: recordingFetch(() => json(200, { data: [{ id: AI_CHECK_CRED.model }] })).fetch,
    });
    expect(r.lines[0]).toMatch(/ tlsEnv=NODE_EXTRA_CA_CERTS proxyEnv=HTTPS_PROXY systemCa=no data=arg$/);
    expect(r.out).not.toContain("corp-ca.pem");
    expect(r.out).not.toContain("proxy.corp-test");
  });

  it("tham số lạ → FAIL bad_args, exit 2, cách dùng ra stderr; APP_DATA_DIR tương đối → data_dir_invalid, exit 2", async () => {
    const bad = await run({ argv: ["--wat"] });
    expect(bad.code).toBe(2);
    expect(bad.lines).toEqual(["ai-check FAIL bad_args"]);
    expect(bad.err).toContain("pnpm -s ai-check");
    const rel = await run({ env: { APP_DATA_DIR: "relative/dir" } });
    expect(rel.code).toBe(2);
    expect(rel.lines).toEqual(["ai-check FAIL data_dir_invalid data=APP_DATA_DIR"]);
  });

  it("--help → cách dùng, exit 0", async () => {
    const r = await run({ argv: ["--help"] });
    expect(r.code).toBe(0);
    expect(r.out).toContain("pnpm -s ai-check");
  });
});
