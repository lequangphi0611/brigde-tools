import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildDeps, catchupAiPreflight, openSlackMemoTrialRuntime } from "./composition-root.ts";
import { baseUrlFingerprint } from "./contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { loadAppConfig } from "./shared/infrastructure/app-config.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import { fakeMessagesFetch, messageResponse } from "./tools/translator/test-harness/fake-messages-fetch.ts";

// 172 AC-12 (ADR-0071): runtime của lệnh chấm thử Slack Catchup ở composition root: app.db chỉ đọc, credential của chủ key app,
// kiểm khoá gateway trước khi đọc Slack, AI chỉ qua buildRealCatchupAi. Không mạng, không AI thật.

const CRED = { token: "sk-test-TOKEN-172", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" } as const;
const FP = baseUrlFingerprint(CRED.baseUrl);
const REQUEST = { systemPrompt: "sys", content: "{\"points\":[]}", outputSchema: { type: "object" } };

const root = mkdtempSync(path.join(tmpdir(), "ghit-memo-trial-wiring-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
let dataDir: string;

beforeEach(() => {
  const work = path.join(root, `w-${++n}`);
  dataDir = path.join(work, "data");
  mkdirSync(dataDir, { recursive: true });
  const cliConfig = path.join(work, "cli.json");
  writeFileSync(cliConfig, JSON.stringify({ command: process.execPath, args: ["-e", "process.exit(1)"], timeoutSeconds: 30 }));
  writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ project: { owner: "fake", number: 1 }, pollIntervalMin: 7, claudeCliConfig: cliConfig }));
});

/** Lưu base URL và key của app qua đúng đường của trang cài đặt (nhánh thật), niêm phong bằng khoá chủ file `<dataDir>/secrets`. */
function seedStore(opts: { key?: boolean } = {}): void {
  const storage = openAppStorage({ path: path.join(dataDir, "app.db") });
  try {
    const loaded = loadAppConfig({ dataDir, readFile: (p) => readFileSync(p, "utf8") });
    if (!loaded.ok) throw new Error(loaded.error.code);
    const deps = buildDeps("real", { config: loaded.config, storage, dataDir, ghHost: "ghes.example.test", log: () => {}, schedule: () => () => {} });
    expect(deps.aiSettings.saveBaseUrl.save(CRED.baseUrl, 1)).toEqual({ ok: true });
    if (opts.key ?? true) expect(deps.aiSettings.saveAppKey.save({ token: CRED.token, model: CRED.model, authHeader: CRED.authHeader }, 1)).toEqual({ ok: true });
    storage.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    storage.close();
  }
}

describe("172 catchupAiPreflight", () => {
  it("credential chưa dùng được → lý do của kho; dấu vân khớp → ok; lệch → gateway_changed; sai dạng → gateway_not_confirmed", () => {
    const ready = { ok: true as const, credential: CRED };
    expect(catchupAiPreflight({ ok: false, reason: "key_not_set" }, FP)).toEqual({ ok: false, reason: "key_not_set" });
    expect(catchupAiPreflight(ready, FP)).toEqual({ ok: true });
    expect(catchupAiPreflight(ready, "00000000")).toEqual({ ok: false, reason: "gateway_changed" });
    expect(catchupAiPreflight(ready, "xyz")).toEqual({ ok: false, reason: "gateway_not_confirmed" });
    expect(catchupAiPreflight(ready, null)).toEqual({ ok: false, reason: "gateway_not_confirmed" });
  });
});

describe("172 openSlackMemoTrialRuntime: lắp thật", () => {
  it("không có app.db → db_missing, không tạo app.db", () => {
    expect(openSlackMemoTrialRuntime(dataDir)).toEqual({ ok: false, reason: "db_missing" });
    expect(() => readFileSync(path.join(dataDir, "app.db"))).toThrow();
  });

  it("chưa có key của app → checkAi trả key_not_set", () => {
    seedStore({ key: false });
    const opened = openSlackMemoTrialRuntime(dataDir);
    if (!opened.ok) throw new Error(opened.reason);
    try {
      expect(opened.runtime.checkAi(FP)).toEqual({ ok: false, reason: "key_not_set" });
    } finally {
      opened.runtime.close();
    }
  });

  it("checkAi so dấu vân base URL của credential đã lưu; buildAi gọi đúng gateway bằng key của app, lệch dấu vân thì không request", async () => {
    seedStore();
    const api = fakeMessagesFetch(() => messageResponse(JSON.stringify({ points: [] }), { model: "claude-mai" }));
    const opened = openSlackMemoTrialRuntime(dataDir, { fetch: api.fetch });
    if (!opened.ok) throw new Error(opened.reason);
    try {
      expect(opened.runtime.checkAi(FP)).toEqual({ ok: true });
      expect(opened.runtime.checkAi("00000000")).toEqual({ ok: false, reason: "gateway_changed" });
      expect(await opened.runtime.buildAi(FP).call(REQUEST, {})).toEqual({ ok: true, output: { points: [] }, model: "claude-mai", usage: { inputTokens: 1, outputTokens: 1 } });
      expect(api.sent).toHaveLength(1);
      expect(api.sent[0]?.url).toBe(`${CRED.baseUrl}/v1/messages`);
      expect(api.sent[0]?.headers.get("authorization")).toBe(`Bearer ${CRED.token}`);
      expect(await opened.runtime.buildAi("00000000").call(REQUEST, {})).toEqual({ ok: false, reason: "gateway_changed" });
      expect(api.sent).toHaveLength(1);
    } finally {
      opened.runtime.close();
    }
  });
});
