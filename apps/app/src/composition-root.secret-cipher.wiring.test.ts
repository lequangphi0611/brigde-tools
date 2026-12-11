import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "./composition-root.ts";
import { startup } from "./startup.ts";
import { tokenContext } from "./contexts/ai-secrets/application/ai-secrets.ts";
import { SqliteAiSecretRepository } from "./contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { SEALED_067_ENTRIES, SEALED_067_KEY_ID, SEALED_067_MASTER_KEY_FILE, type Sealed067Entry } from "./contexts/ai-secrets/infrastructure/testing/sealed-067.fixture.ts";
import { MASTER_KEY_FILE_NAME } from "./shared/infrastructure/secrets/file-master-key-store.ts";
import type { SealContext } from "./shared/ports/secret-cipher.port.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

// 087 AC-9, AC-6: composition root dựng MỘT khoá chủ + MỘT cipher mỗi nhánh; Kho bí mật AI và mọi loại bí mật dùng chung;
// nhánh thật mở được dữ liệu 067 (fixture) mà không tạo/đổi/dời file khoá chủ.

const TEST_A: SealContext = { kind: { namespace: "test-a", field: "secret" }, subject: "user:7" };
const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const entry = (name: string) => SEALED_067_ENTRIES.find((e) => e.name === name) as Sealed067Entry;

describe("087 AC-9 cấu trúc: mỗi nhánh đúng một kho khoá chủ và một cipher", () => {
  const source = readFileSync(fileURLToPath(new URL("./composition-root.ts", import.meta.url)), "utf8");
  const count = (needle: string) => source.split(needle).length - 1;

  it("cipher chỉ dựng ở secretKernelOf (dùng cho cả hai nhánh) và ở runtime chỉ đọc của translate-parity; wireAiSecrets nhận cipher, không tự dựng", () => {
    expect(count("new AesGcmSecretCipher(")).toBe(2);
    expect(source).toMatch(/function secretKernelOf\(masterKeys: MasterKeyStore\): SecretKernel \{\n\s+return \{ masterKeys, cipher: new AesGcmSecretCipher\(masterKeys\) \};/);
    expect(count("secretKernelOf(")).toBe(3); // khai báo + nhánh fake + nhánh thật
    expect(count("new InMemoryMasterKeyStore(")).toBe(1);
    expect(count("new FileMasterKeyStore(")).toBe(2); // nhánh thật + translate-parity (bọc chỉ đọc)
    expect(source).toMatch(/wireAiSecrets\(\{[^}]*cipher: secrets\.cipher/);
  });
});

describe("087 AC-9 nhánh fake: Kho bí mật AI và harness master-key dùng đúng instance kernel", () => {
  let deps: Deps;
  beforeEach(() => {
    deps = buildDeps("fake");
  });
  afterEach(() => deps.storage.close());

  const masterKey = (state: "lost" | "corrupt") =>
    deps.harness!.aiSecrets.routes.request("/master-key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ state }) });

  it("giá trị AI niêm phong bằng deps.secrets.cipher mở được qua Kho bí mật AI (cùng khoá chủ giả)", () => {
    const sealed = deps.secrets.cipher.seal(TOKEN, tokenContext("app"));
    expect(sealed.masterKey.created).toBe(true);
    expect(deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true }); // dùng khoá đã tạo, không tạo mới
    expect(deps.secrets.masterKeys.read()).toMatchObject({ ok: true, key: { keyId: sealed.masterKey.keyId } });
    new SqliteAiSecretRepository(deps.storage).saveKey({ owner: "app", sealedToken: sealed.sealed, tokenHint: "sk-…WXYZ", model: "m", authHeader: "bearer", createdAt: "t", updatedAt: "t", updatedBy: 1 });
    expect(deps.aiCredentials.resolve("app")).toEqual({ ok: true, credential: { token: TOKEN, baseUrl: URL_, model: "m", authHeader: "bearer" } });
  });

  it("harness master-key lost/corrupt tác động mọi loại: AI về needs_reentry, loại test-a không mở được", async () => {
    expect(deps.aiSettings.saveBaseUrl.save(URL_, 1)).toEqual({ ok: true });
    expect(deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1)).toEqual({ ok: true });
    const other = deps.secrets.cipher.seal("pat-of-kind-a", TEST_A).sealed;
    expect(deps.secrets.cipher.open(other, TEST_A)).toEqual({ ok: true, plain: "pat-of-kind-a" });

    expect((await masterKey("lost")).status).toBe(200);
    expect(deps.aiSettings.getSettings.read()).toMatchObject({ baseUrl: { state: "needs_reentry" }, appKey: { state: "needs_reentry" } });
    expect(deps.secrets.cipher.open(other, TEST_A)).toEqual({ ok: false, reason: "master_key_missing" });

    expect((await masterKey("corrupt")).status).toBe(200);
    expect(deps.secrets.cipher.open(other, TEST_A)).toEqual({ ok: false, reason: "unreadable" });
    expect(deps.aiCredentials.resolve("app")).toMatchObject({ ok: false });
  });
});

describe("087 AC-6, AC-9 nhánh thật trên dataDir tạm", () => {
  let dir: string;
  const prev = process.env["APP_DATA_DIR"];
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "ghit-087-"));
    process.env["APP_DATA_DIR"] = dir;
  });
  afterEach(() => {
    if (prev === undefined) delete process.env["APP_DATA_DIR"];
    else process.env["APP_DATA_DIR"] = prev;
    rmSync(dir, { recursive: true, force: true });
  });

  const secretsDir = () => path.join(dir, "secrets");
  const keyFile = () => path.join(secretsDir(), MASTER_KEY_FILE_NAME);

  /** Khởi động nhánh thật; `seed` chạy trên DB đã migrate, trước khi composition root đọc trạng thái. */
  function boot(seed: (repo: SqliteAiSecretRepository) => void = () => {}) {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, pollIntervalMin: 5, claudeCliConfig: path.join(dir, "missing-cli.json") }));
    const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: () => ({ ok: true as const, release: () => {} }) });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    seed(new SqliteAiSecretRepository(started.storage));
    const fake = setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghes.example.test" });
    const lines: string[] = [];
    const deps = buildDeps("real", {
      config: started.config,
      storage: started.storage,
      dataDir: started.dataDir,
      log: (l) => void lines.push(l),
      gh: fake.config,
      schedule: () => () => {},
      translationSchedule: () => () => {},
      port: 4317,
      ghHost: "ghes.example.test",
    });
    return { deps, lines };
  }

  it("AC-6 dataDir có khoá chủ + giá trị 067 (fixture): STATE set/set, credential mở đúng, không tạo/đổi tên/dời file khoá; niêm phong mới dùng khoá đó", () => {
    mkdirSync(secretsDir());
    writeFileSync(keyFile(), SEALED_067_MASTER_KEY_FILE);
    const token = entry("token app");
    const base = entry("base_url app");
    const { deps, lines } = boot((repo) => {
      repo.saveBaseUrl(base.sealed, "2026-12-01T00:00:00.000Z", 1);
      repo.saveKey({ owner: "app", sealedToken: token.sealed, tokenHint: "sk-…CDEF", model: "team-default", authHeader: "bearer", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", updatedBy: 1 });
    });
    try {
      expect(lines).toContain("[ai-secrets] STATE baseUrl=set appKey=set");
      expect(lines.filter((l) => /MASTER_KEY_CREATED|MASTER_KEY_SET_ASIDE|NEEDS_REENTRY/.test(l))).toEqual([]);
      expect(deps.aiCredentials.resolve("app")).toEqual({ ok: true, credential: { token: token.plain, baseUrl: base.plain, model: "team-default", authHeader: "bearer" } });

      // niêm phong mới (AI và loại khác) dùng đúng khoá chủ fixture, không tạo file mới
      expect(deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "team-default" }, 1)).toEqual({ ok: true });
      expect(deps.secrets.cipher.seal("pat-of-kind-a", TEST_A).masterKey).toEqual({ keyId: SEALED_067_KEY_ID, created: false, setAside: false });
      expect(lines.filter((l) => l.startsWith("[ai-secrets] MASTER_KEY"))).toEqual([]);
      expect(readdirSync(secretsDir())).toEqual([MASTER_KEY_FILE_NAME]);
      expect(readFileSync(keyFile(), "utf8")).toBe(SEALED_067_MASTER_KEY_FILE);
    } finally {
      deps.storage.close();
    }
  });

  it("AC-6 chưa có khoá chủ: lần niêm phong đầu tạo đúng file ai-master.key dạng bt-master-v1:, một dòng MASTER_KEY_CREATED; AC-9 một khoá cho AI và loại khác", () => {
    const { deps, lines } = boot();
    try {
      expect(lines).toContain("[ai-secrets] STATE baseUrl=not_set appKey=not_set");
      expect(deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1)).toEqual({ ok: true });
      expect(readdirSync(secretsDir())).toEqual([MASTER_KEY_FILE_NAME]);
      expect(readFileSync(keyFile(), "utf8").startsWith("bt-master-v1:")).toBe(true);
      const created = lines.filter((l) => l.startsWith("[ai-secrets] MASTER_KEY_CREATED"));
      expect(created).toHaveLength(1);
      const keyId = /keyId=([0-9a-f]{8})$/.exec(created[0] as string)?.[1];
      expect(deps.secrets.cipher.seal("pat-of-kind-a", TEST_A).masterKey).toEqual({ keyId, created: false, setAside: false });

      // mất file khoá: AI và loại khác cùng mất
      const other = deps.secrets.cipher.seal("pat-of-kind-a", TEST_A).sealed;
      rmSync(keyFile());
      expect(deps.aiSettings.getSettings.read().appKey).toMatchObject({ state: "needs_reentry" });
      expect(deps.secrets.cipher.open(other, TEST_A)).toEqual({ ok: false, reason: "master_key_missing" });
    } finally {
      deps.storage.close();
    }
  });
});
