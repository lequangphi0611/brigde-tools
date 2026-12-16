import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { FAKE_CLAUDE_CLI_PATH } from "@app/ai-core/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildDeps, translateParityRuntime } from "../../../../composition-root.ts";
import { loadAppConfig } from "../../../../shared/infrastructure/app-config.ts";
import { openAppStorage } from "../../../../shared/infrastructure/sqlite/app-storage.ts";
import { ControllableClock } from "../../../../shared/testing/controllable-clock.ts";
import { echoTranslationJson, fakeMessagesFetch, jsonResponse, messageResponse, segmentsOf, type ResponderContext } from "../../test-harness/fake-messages-fetch.ts";
import { runTranslateParity } from "./run-translate-parity.ts";

const CRED = { token: "sk-test-TOKEN-070", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" } as const;
const HOST = "litellm.corp-test.local";
const A = { title: "ログイン画面の不具合", body: "手順:\n```\nnpm test テスト\n```\n詳細は https://example.test/a を見る", url: "https://ghe.corp-test.local/o/r/issues/1" };
const B = { title: "検索が遅い", body: "検索結果の表示に時間がかかる", comments: [{ body: "再現しました" }, { body: "修正予定です" }] };

const root = mkdtempSync(path.join(tmpdir(), "ghit-parity-wiring-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
let work: string;
let dataDir: string;
let samplesDir: string;
let record: string;
let configPath: string;

beforeEach(() => {
  work = path.join(root, `w-${++n}`);
  dataDir = path.join(work, "data");
  samplesDir = path.join(work, "samples");
  record = path.join(work, "cli-calls.jsonl");
  mkdirSync(samplesDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(path.join(samplesDir, "a.json"), JSON.stringify(A));
  writeFileSync(path.join(samplesDir, "b.json"), JSON.stringify(B));
  writeFileSync(path.join(samplesDir, "note.txt"), "x");
  configPath = path.join(work, "cli.json");
  writeFileSync(configPath, JSON.stringify({ command: process.execPath, args: [FAKE_CLAUDE_CLI_PATH, "--fake-record", record], timeoutSeconds: 30 }));
});

/**
 * `app.db` đủ migration và Kho bí mật AI có CRED, lưu qua đúng đường của trang cài đặt (nhánh thật của composition root):
 * niêm phong bằng khoá chủ file `<dataDir>/secrets/ai-master.key`.
 */
function seedStore(opts: { baseUrl?: boolean; key?: boolean; translationRows?: number } = {}): void {
  writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ project: { owner: "fake", number: 1 }, pollIntervalMin: 7, claudeCliConfig: configPath }));
  const storage = openAppStorage({ path: path.join(dataDir, "app.db") });
  try {
    const loaded = loadAppConfig({ dataDir, readFile: (p) => readFileSync(p, "utf8") });
    if (!loaded.ok) throw new Error(loaded.error.code);
    const deps = buildDeps("real", { config: loaded.config, storage, dataDir, ghHost: "ghes.example.test", log: () => {}, schedule: () => () => {} });
    if (opts.baseUrl ?? true) expect(deps.aiSettings.saveBaseUrl.save(CRED.baseUrl, 1)).toEqual({ ok: true });
    if (opts.key ?? true) expect(deps.aiSettings.saveAppKey.save({ token: CRED.token, model: CRED.model, authHeader: CRED.authHeader }, 1)).toEqual({ ok: true });
    const insert = storage.raw.prepare("INSERT INTO translation (source_hash, direction, glossary_version, prompt_version, configured_model, text, model, created_at) VALUES (?, 'ja>vi', 'g0', 'p0', '', 'cũ', NULL, '2026-12-01T00:00:00Z')");
    for (let i = 0; i < (opts.translationRows ?? 0); i++) insert.run(`hash-${i}`);
    storage.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    storage.close();
  }
}

const cliCalls = (): number => (existsSync(record) ? readFileSync(record, "utf8").trim().split("\n").filter(Boolean).length : 0);
const sha = (file: string): string => createHash("sha256").update(readFileSync(file)).digest("hex");
const count = (table: string): number => {
  const db = new DatabaseSync(path.join(dataDir, "app.db"), { readOnly: true });
  try {
    return (db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;
  } finally {
    db.close();
  }
};

async function run(argv: string[], fetch = fakeMessagesFetch().fetch, at = "2026-12-11T03:04:05Z") {
  let out = "";
  let err = "";
  const clock = new ControllableClock();
  clock.set(at);
  const code = await runTranslateParity({
    argv,
    env: { APP_DATA_DIR: dataDir },
    cwd: work,
    platform: process.platform,
    homedir: work,
    stdout: { write: (c) => void (out += c) },
    stderr: { write: (c) => void (err += c) },
    runtime: translateParityRuntime(),
    clock,
    fetch,
  });
  const lines = out.split("\n").filter(Boolean);
  return { code, out, err, last: lines.at(-1) ?? "" };
}

const reportDir = (stamp = "20261211T030405Z") => path.join(dataDir, "parity", stamp);
const readReport = (dir = reportDir()) => JSON.parse(readFileSync(path.join(dir, "report.json"), "utf8")) as Record<string, any>;
const sampleOf = (report: Record<string, any>, file: string) => (report["samples"] as Array<Record<string, any>>).find((s) => s["file"] === file)!;

describe("AC-17 lắp thật ở composition root", () => {
  it("cả hai phía ok: phía CLI spawn fake CLI, phía API qua AnthropicApiProvider tới <baseUrl>/v1/messages với model của key", async () => {
    seedStore();
    const f = fakeMessagesFetch();
    const r = await run([samplesDir, "--config", configPath], f.fetch);
    expect(r.code).toBe(0);
    expect(r.last).toMatch(/^translate-parity OK samples=2 ignored=1 inputErr=0 cliOk=2 cliFail=0 apiOk=2 apiFail=0 .* fallback=0 data=APP_DATA_DIR$/);
    expect(cliCalls()).toBe(2);
    expect(f.sent).toHaveLength(2);
    for (const s of f.sent) {
      expect(s.url).toBe(`${CRED.baseUrl}/v1/messages`);
      expect(s.body.model).toBe(CRED.model);
      expect(s.headers.get("authorization")).toBe(`Bearer ${CRED.token}`);
    }
    const report = readReport();
    expect(sampleOf(report, "b.json")["claude-cli"]["translations"]).toEqual({ title: `[vi] ${B.title}`, body: `[vi] ${B.body}`, "comment-1": "[vi] 再現しました", "comment-2": "[vi] 修正予定です" });
    expect(sampleOf(report, "b.json")["anthropic-api"]["translations"]["comment-2"]).toBe("[vi] 修正予定です");
    expect(sampleOf(report, "a.json")["anthropic-api"]["model"]).toBe("corp/fast-reported");
    expect(report["api"]).toEqual({ requestedModel: CRED.model, maxOutputTokens: 16_384 });
    // AC-12: không lộ token, base URL, host ở stdout/stderr/báo cáo
    const texts = [r.out, r.err, ...readdirSync(reportDir()).map((f) => readFileSync(path.join(reportDir(), f), "utf8"))];
    expect(texts.filter((t) => t.includes(CRED.token) || t.includes(CRED.baseUrl) || t.includes(HOST))).toEqual([]);
  });

  it("--model và --max-tokens tới request thật", async () => {
    seedStore();
    const f = fakeMessagesFetch();
    const r = await run([samplesDir, "--config", configPath, "--model", "corp/Other", "--max-tokens", "8192"], f.fetch);
    expect(r.code).toBe(0);
    for (const s of f.sent) {
      expect(s.body.model).toBe("corp/Other");
      expect(s.body.max_tokens).toBe(8192);
    }
  });
});

describe("AC-11 lùi JSON qua prompt và max_tokens qua provider thật (fetch giả bọc bởi fetch đếm của lệnh)", () => {
  it("a.json: 400 ở structured rồi 200 ở lần lùi → requests = 2; b.json: stop_reason max_tokens → bad_output, stopMaxTokens = 1", async () => {
    seedStore();
    const respond = (ctx: ResponderContext) => {
      const first = segmentsOf(ctx.content)[0]?.text;
      if (first === A.title) {
        return ctx.mode === "output_config"
          ? jsonResponse(400, { type: "error", error: { type: "invalid_request_error", message: `Unknown parameter: output_config ${CRED.token}` } })
          : messageResponse(echoTranslationJson(ctx.content));
      }
      return messageResponse(echoTranslationJson(ctx.content), { stop_reason: "max_tokens" });
    };
    const f = fakeMessagesFetch(respond);
    const r = await run([samplesDir, "--config", configPath], f.fetch);
    expect(r.code).toBe(0);
    expect(r.last).toContain("apiOk=1 apiFail=1");
    expect(r.last).toContain("fallback=1");
    const report = readReport();
    const aApi = sampleOf(report, "a.json")["anthropic-api"];
    expect(aApi).toMatchObject({ outcome: "ok", calls: [{ result: "ok", requests: 2 }] });
    const bApi = sampleOf(report, "b.json")["anthropic-api"];
    expect(bApi).toMatchObject({ outcome: "fail", code: "translate:output_too_large", calls: [{ result: "bad_output", requests: 1 }] });
    expect(bApi["diagnostic"]).toContain("stop=max_tokens");
    const s = report["summary"]["anthropic-api"];
    expect(s).toMatchObject({ fallbackCalls: 1, stopMaxTokens: 1 });
    expect(typeof s["msMedian1Request"]).toBe("number");
    expect(typeof s["msMedian2Requests"]).toBe("number");
    expect(f.sent).toHaveLength(3);
    expect(f.sent.map((x) => x.method)).toEqual(["POST", "POST", "POST"]);
    for (const x of f.sent) expect(new URL(x.url).origin).toBe(new URL(CRED.baseUrl).origin);
    expect(readFileSync(path.join(reportDir(), "report.json"), "utf8")).not.toContain(CRED.token);
  });
});

describe("AC-13 không cache, không ghi app.db, không tạo khoá chủ", () => {
  it("hai lần chạy: phía CLI đều gọi engine; app.db không đổi byte, số hàng, schema; secrets không có file mới", async () => {
    seedStore({ translationRows: 3 });
    const db = path.join(dataDir, "app.db");
    const before = { sha: sha(db), translation: count("translation"), job: count("job"), secrets: readdirSync(path.join(dataDir, "secrets")) };
    const version = (() => {
      const d = new DatabaseSync(db, { readOnly: true });
      try {
        return (d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
      } finally {
        d.close();
      }
    })();
    expect(before.translation).toBe(3);

    const r1 = await run([samplesDir, "--config", configPath], fakeMessagesFetch().fetch, "2026-12-11T03:04:05Z");
    expect(cliCalls()).toBe(2);
    const r2 = await run([samplesDir, "--config", configPath], fakeMessagesFetch().fetch, "2026-12-11T03:04:06Z");
    expect([r1.code, r2.code]).toEqual([0, 0]);
    expect(cliCalls()).toBe(4);

    expect(sha(db)).toBe(before.sha);
    expect(count("translation")).toBe(3);
    expect(count("job")).toBe(before.job);
    const d = new DatabaseSync(db, { readOnly: true });
    try {
      expect((d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(version);
    } finally {
      d.close();
    }
    expect(readdirSync(path.join(dataDir, "secrets"))).toEqual(before.secrets);
    // Kết nối chỉ đọc vào DB ở chế độ WAL có thể để lại -wal/-shm (tệp nội bộ của SQLite); -wal rỗng = không khung ghi nào.
    expect(readdirSync(dataDir).filter((f) => !/^app\.db-(wal|shm)$/.test(f)).sort()).toEqual(["app.db", "config.json", "parity", "secrets"]);
    const wal = path.join(dataDir, "app.db-wal");
    if (existsSync(wal)) expect(readFileSync(wal).length).toBe(0);
  });

  it("khoá chủ mất (key đã lưu) → credential:key_needs_reentry, không tạo khoá; kho chưa có key → credential:key_not_set", async () => {
    seedStore();
    rmSync(path.join(dataDir, "secrets"), { recursive: true });
    const r = await run([samplesDir, "--config", configPath]);
    expect(r.last).toBe("translate-parity FAIL credential:key_needs_reentry data=APP_DATA_DIR");
    expect(r.code).toBe(2);
    expect(existsSync(path.join(dataDir, "secrets"))).toBe(false);
    expect(cliCalls()).toBe(0);
  });
});

describe("AC-6 lỗi đầu lệnh với DB/kho thật: không gọi engine nào, không tạo thư mục báo cáo", () => {
  async function expectFail(code: string, exit: number) {
    const f = fakeMessagesFetch();
    const r = await run([samplesDir, "--config", configPath], f.fetch);
    expect(r.last.startsWith(`translate-parity FAIL ${code}`)).toBe(true);
    expect(r.code).toBe(exit);
    expect(cliCalls()).toBe(0);
    expect(f.sent).toHaveLength(0);
    expect(existsSync(path.join(dataDir, "parity"))).toBe(false);
  }

  it("không có app.db → storage:db_missing, không tạo app.db", async () => {
    await expectFail("storage:db_missing", 2);
    expect(existsSync(path.join(dataDir, "app.db"))).toBe(false);
  });

  it("app.db ở schema 18 → storage:schema_outdated, không migrate", async () => {
    const d = new DatabaseSync(path.join(dataDir, "app.db"));
    d.exec("PRAGMA user_version = 18");
    d.close();
    await expectFail("storage:schema_outdated", 2);
    const again = new DatabaseSync(path.join(dataDir, "app.db"), { readOnly: true });
    expect((again.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(18);
    again.close();
  });

  it("app.db hỏng → storage:db_corrupt (exit 1)", async () => {
    writeFileSync(path.join(dataDir, "app.db"), Buffer.alloc(4096, 7));
    await expectFail("storage:db_corrupt", 1);
  });

  it("kho chưa có key → credential:key_not_set", async () => {
    seedStore({ key: false, baseUrl: false });
    await expectFail("credential:key_not_set", 2);
    expect(existsSync(path.join(dataDir, "secrets"))).toBe(false);
  });

  it("chưa đặt base URL → credential:base_url_not_set", async () => {
    seedStore({ baseUrl: false });
    await expectFail("credential:base_url_not_set", 2);
  });
});
