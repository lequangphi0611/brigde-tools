import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildDeps, sessionReviewRuntime, type SessionReviewRuntimeOptions } from "./composition-root.ts";
import { AiProviderSetting } from "./contexts/ai-secrets/application/ai-provider-setting.ts";
import { loadAppConfig } from "./shared/infrastructure/app-config.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "./shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { fakeMessagesFetch, messageResponse } from "./tools/translator/test-harness/fake-messages-fetch.ts";

// 203 (ADR-0082): AI của app cho lệnh session-review. Không mạng, không AI thật: Claude CLI là một script node, gateway là fetch giả.

const CRED = { token: "sk-test-TOKEN-203", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" } as const;
const REQUEST = { systemPrompt: "lời dặn", content: "NOIDUNG", outputSchema: { type: "object" } };
const root = mkdtempSync(path.join(tmpdir(), "session-review-wiring-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
let dataDir = "";
let cliConfig = "";
let seenBy = "";
/** Thư mục người dùng giả: không đọc cài đặt Claude Code thật của máy chạy test. */
const home = (): string => path.join(dataDir, "..", "home");
const settings = (s: object): void => {
  mkdirSync(path.join(home(), ".claude"), { recursive: true });
  writeFileSync(path.join(home(), ".claude", "settings.json"), JSON.stringify(s));
};
const signal = new AbortController().signal;

const writeCli = (o: Record<string, unknown> = {}): void => writeFileSync(cliConfig, JSON.stringify({ command: process.execPath, args: [path.join(root, "cli.mjs")], env: { SEEN: seenBy }, ...o }));
beforeEach(() => {
  const work = path.join(root, `w-${++n}`);
  dataDir = path.join(work, "data");
  mkdirSync(dataDir, { recursive: true });
  cliConfig = path.join(work, "cli.json");
  seenBy = path.join(work, "seen.json");
  writeFileSync(path.join(root, "cli.mjs"), `import{writeFileSync}from"node:fs";let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{writeFileSync(process.env.SEEN,JSON.stringify({argv:process.argv.slice(2),stdin:s}));console.log(JSON.stringify({type:"result",is_error:false,structured_output:{findings:[]},modelUsage:{m:{}},usage:{output_tokens:3}}))});`);
  writeCli();
  writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ claudeCliConfig: cliConfig }));
});

function seed(o: { api?: boolean; key?: boolean; model?: string; baseUrl?: string } = {}): void {
  const storage = openAppStorage({ path: path.join(dataDir, "app.db") });
  try {
    if (o.api !== true) return;
    const loaded = loadAppConfig({ dataDir, readFile: (p) => readFileSync(p, "utf8") });
    if (!loaded.ok) throw new Error(loaded.error.code);
    const deps = buildDeps("real", { config: loaded.config, storage, dataDir, ghHost: "ghes.example.test", log: () => {}, schedule: () => () => {} });
    expect(deps.aiSettings.saveBaseUrl.save(o.baseUrl ?? CRED.baseUrl, 1)).toEqual({ ok: true });
    if (o.key ?? true) expect(deps.aiSettings.saveAppKey.save({ token: CRED.token, model: o.model ?? CRED.model, authHeader: CRED.authHeader }, 1)).toEqual({ ok: true });
    new AiProviderSetting(new SqliteSettingStore(storage)).write("anthropic-api");
  } finally {
    storage.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    storage.close();
  }
}
const runtime = (o: SessionReviewRuntimeOptions = {}) => sessionReviewRuntime({ env: {}, homedir: home(), ...o });
async function mark(o: SessionReviewRuntimeOptions = {}): Promise<string> {
  const r = await runtime(o).recipient(dataDir);
  if (!r.ok) throw new Error(r.reason);
  return r.recipient.mark;
}

describe("sessionReviewRuntime: AI đang cấu hình của app (203 AC-3)", () => {
  it("Claude CLI: nội dung đi qua stdin, lời dặn ở argv, đủ các cờ khoá tool; trả lời và số token", async () => {
    seed();
    const r = await runtime().recipient(dataDir);
    expect(r).toEqual({ ok: true, recipient: { mark: expect.stringMatching(/^[0-9a-f]{8}$/) as string, provider: "claude-cli", gateway: false, parts: expect.any(Object) as object, maxChars: 30_000 } });
    expect(await runtime().ai(dataDir).call(REQUEST, { recipient: await mark(), signal })).toEqual({ ok: true, output: { findings: [] }, inputTokens: null, outputTokens: 3 });
    const seen = JSON.parse(readFileSync(seenBy, "utf8")) as { argv: string[]; stdin: string };
    expect(seen.stdin).toContain("NOIDUNG");
    expect(seen.argv.join(" ")).not.toContain("NOIDUNG");
    expect(seen.argv).toEqual(expect.arrayContaining(["--tools", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "lời dặn"]));
    expect(seen.argv[seen.argv.indexOf("--tools") + 1]).toBe("");
  });

  it("dấu đổi khi đổi lệnh, tham số, địa chỉ, tài khoản, model; và nói được phần nào đổi", async () => {
    seed();
    const parts = async (o: SessionReviewRuntimeOptions = {}) => {
      const r = await runtime(o).recipient(dataDir);
      if (!r.ok) throw new Error(r.reason);
      return r.recipient;
    };
    const base = await parts();
    const changed = async (o: SessionReviewRuntimeOptions = {}) => {
      const now = await parts(o);
      expect(now.mark === base.mark).toBe(Object.entries(base.parts).every(([k, v]) => now.parts[k as keyof typeof now.parts] === v));
      return Object.entries(base.parts).filter(([k, v]) => now.parts[k as keyof typeof now.parts] !== v).map(([k]) => k).join();
    };
    writeCli({ timeoutSeconds: 99 });
    expect(await changed({ env: { PATH: "/x", LANG: "vi" } })).toBe("");
    for (const k of ["ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "HTTPS_PROXY", "https_proxy", "ALL_PROXY"]) expect(await changed({ env: { [k]: "x" } }), k).toBe("address");
    for (const k of ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CONFIG_DIR"]) expect(await changed({ env: { [k]: "x" } }), k).toBe("account");
    // Máy dev hay có sẵn các biến này cho việc khác: không định tuyến Claude thì không hỏi lại và không nói sai nơi nhận.
    for (const [k, v] of [["OPENAI_BASE_URL", "https://o.invalid"], ["VITE_API_BASE_URL", "https://v.invalid"], ["CLAUDE_CODE_USE_BEDROCK", "0"], ["CLAUDE_CODE_USE_POWERSHELL_TOOL", "1"], ["AWS_REGION", "x"], ["AWS_PROFILE", "x"], ["AWS_SESSION_TOKEN", "x"]] as const) {
      const env = { [k]: v };
      expect([await changed({ env }), (await parts({ env })).gateway], k).toEqual(["", false]);
    }
    const bedrock = await parts({ env: { CLAUDE_CODE_USE_BEDROCK: "1" } });
    expect(bedrock.gateway).toBe(true);
    expect((await parts({ env: { CLAUDE_CODE_USE_BEDROCK: "1", AWS_REGION: "x" } })).mark).not.toBe(bedrock.mark);
    expect((await parts({ env: { CLAUDE_CODE_USE_BEDROCK: "1", AWS_PROFILE: "x" } })).parts.account).not.toBe(bedrock.parts.account);
    expect((await parts({ env: { CLAUDE_CODE_OAUTH_TOKEN: "một" } })).mark).not.toBe((await parts({ env: { CLAUDE_CODE_OAUTH_TOKEN: "hai" } })).mark);
    expect(await changed({ env: { ANTHROPIC_MODEL: "x" } })).toBe("model");
    writeCli({ env: { SEEN: seenBy, ANTHROPIC_BASE_URL: "https://a.invalid" } });
    expect([await changed(), (await parts()).gateway]).toEqual(["address", true]);
    writeCli({ args: [path.join(root, "cli.mjs"), "--model", "khac"] });
    expect(await changed()).toBe("model");
    writeCli({ args: [path.join(root, "cli.mjs"), "--them"] });
    expect(await changed()).toBe("way");
  });

  it("đọc phần định tuyến trong file --settings và trong cài đặt Claude Code của người dùng; đổi quyền hay model hằng ngày thì không hỏi lại", async () => {
    seed();
    const base = await mark();
    settings({ permissions: { allow: ["x"] }, model: "opus" });
    expect(await mark()).toBe(base);
    settings({ env: { ANTHROPIC_BASE_URL: "https://b.invalid" } });
    const gateway = await mark();
    expect(gateway).not.toBe(base);
    settings({ env: { ANTHROPIC_BASE_URL: "https://c.invalid" } });
    expect(await mark()).not.toBe(gateway);
    settings({ apiKeyHelper: "lay-key" });
    expect(await mark()).not.toBe(base);
    settings({});
    const file = path.join(root, `settings-${n}.json`);
    writeFileSync(file, JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://b.invalid" } }));
    writeCli({ args: [path.join(root, "cli.mjs"), "--settings", file] });
    const first = await mark();
    writeFileSync(file, JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://c.invalid" } }));
    expect(new Set([base, first, await mark()]).size).toBe(3);
  });

  it("AI đổi sau khi admin đồng ý: không gọi gì cả", async () => {
    seed();
    const before = await mark();
    writeCli({ args: [path.join(root, "cli.mjs"), "--model", "khac"] });
    expect(await runtime().ai(dataDir).call(REQUEST, { recipient: before, signal })).toEqual({ ok: false, reason: "recipient_changed" });
    expect(() => readFileSync(seenBy)).toThrow();
  });

  it("dài hơn trần thì không gọi", async () => {
    seed();
    writeCli({ maxInputChars: 1_000 });
    expect(await runtime().ai(dataDir).call({ ...REQUEST, content: "x".repeat(1_001) }, { recipient: await mark(), signal })).toEqual({ ok: false, reason: "too_long" });
    expect(() => readFileSync(seenBy)).toThrow();
  });

  it("CLI hỏng, hay bị huỷ: thành mã, không ném lỗi", async () => {
    seed();
    writeCli({ args: ["-e", "process.exit(1)"] });
    expect(await runtime().ai(dataDir).call(REQUEST, { recipient: await mark(), signal })).toEqual({ ok: false, reason: "failed" });
    expect(await runtime().ai(dataDir).call(REQUEST, { recipient: await mark(), signal: AbortSignal.abort() })).toEqual({ ok: false, reason: "aborted" });
  });

  it("API: gọi đúng gateway bằng key của app; đổi model là nơi nhận khác", async () => {
    seed({ api: true });
    const api = fakeMessagesFetch(() => messageResponse(JSON.stringify({ findings: [] }), { model: "m" }));
    const o = { fetch: api.fetch };
    expect(await runtime(o).recipient(dataDir)).toMatchObject({ recipient: { provider: "anthropic-api", maxChars: null } });
    const before = await mark(o);
    expect(await runtime(o).ai(dataDir).call(REQUEST, { recipient: before, signal })).toEqual({ ok: true, output: { findings: [] }, inputTokens: 1, outputTokens: 1 });
    expect(api.sent.map((s) => [s.url, s.headers.get("authorization")])).toEqual([[`${CRED.baseUrl}/v1/messages`, `Bearer ${CRED.token}`]]);
    seed({ api: true, model: "corp/Khac@1" });
    expect(await runtime(o).ai(dataDir).call(REQUEST, { recipient: before, signal })).toEqual({ ok: false, reason: "recipient_changed" });
    seed({ api: true, baseUrl: "https://khac.corp-test.local/gw" });
    expect(await runtime(o).ai(dataDir).call(REQUEST, { recipient: before, signal })).toEqual({ ok: false, reason: "recipient_changed" });
    expect(api.sent).toHaveLength(1);
  });

  it("chưa dùng được thì nói rõ vì sao, không tạo gì", async () => {
    expect(await runtime().recipient(dataDir)).toEqual({ ok: false, reason: "db_missing" });
    expect(() => readFileSync(path.join(dataDir, "app.db"))).toThrow();
    expect(await runtime().recipient("duong-dan-tuong-doi")).toEqual({ ok: false, reason: "data_dir_invalid" });
    seed({ api: true, key: false });
    expect(await runtime().recipient(dataDir)).toEqual({ ok: false, reason: "key_not_set" });
    expect(await runtime().ai(dataDir).call(REQUEST, { recipient: "x", signal })).toEqual({ ok: false, reason: "not_configured" });
  });

  it("cấu hình Claude CLI thiếu hay sai; config.json sai", async () => {
    seed();
    writeFileSync(cliConfig, "{");
    expect(await runtime().recipient(dataDir)).toEqual({ ok: false, reason: "cli_config_invalid" });
    rmSync(cliConfig);
    expect(await runtime().recipient(dataDir)).toEqual({ ok: false, reason: "cli_config_missing" });
    writeFileSync(path.join(dataDir, "config.json"), "{");
    expect(await runtime().recipient(dataDir)).toEqual({ ok: false, reason: "app_config_invalid" });
    rmSync(path.join(dataDir, "config.json"));
    writeCli();
    expect(await runtime({ defaultClaudeCliConfig: cliConfig }).recipient(dataDir)).toMatchObject({ ok: true });
  });
});
