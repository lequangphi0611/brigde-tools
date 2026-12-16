import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { DeleteAppAiKey, GetAiSettings, GetUserAiKey, ResolveAiCredential, ResolveUserAiCredential, SaveAiBaseUrl, SaveAppAiKey, SaveUserAiKey, type AiSecretsDeps } from "../application/ai-secrets.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { AiProviderSetting } from "../application/ai-provider-setting.ts";
import { SharedKeyScopeSetting } from "../application/shared-key-scope.ts";
import { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { AesGcmSecretCipher } from "../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { baseUrlFingerprint } from "./base-url-fingerprint.ts";
import { FileMasterKeyStore, MASTER_KEY_FILE_NAME } from "../../../shared/infrastructure/secrets/file-master-key-store.ts";
import { SqliteAiSecretRepository } from "./sqlite-ai-secret-repository.ts";

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const MIDDLE = "0123456789abcdef";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";

/** Mọi dạng mã hoá thường gặp của một chuỗi bí mật (utf8, hex, base64 và base64url ở 3 độ lệch căn lề). */
function needlesOf(secret: string): Buffer[] {
  const out = [Buffer.from(secret, "utf8"), Buffer.from(Buffer.from(secret).toString("hex"), "utf8")];
  for (const pad of ["", "x", "xx"]) {
    const b64 = Buffer.from(pad + secret).toString("base64").replace(/=+$/, "");
    const skip = Math.ceil((pad.length * 4) / 3);
    const core = b64.slice(skip + (pad.length > 0 ? 1 : 0), b64.length - 2); // bỏ ký tự biên chịu ảnh hưởng của phần đệm/đuôi
    out.push(Buffer.from(core, "utf8"), Buffer.from(core.replaceAll("+", "-").replaceAll("/", "_"), "utf8"));
  }
  return out;
}

describe("067 AC-14 mã hoá khi lưu: DB và bản sao lưu không có bản rõ", () => {
  let dataDir: string;
  let db: Database;
  let deps: AiSecretsDeps;
  let lines: string[];

  beforeEach(() => {
    dataDir = mkdtempSync(path.join(tmpdir(), "bt-rest-"));
    db = openAppStorage({ path: path.join(dataDir, "app.db") });
    const clock = new ControllableClock();
    lines = [];
    deps = { repository: new SqliteAiSecretRepository(db), cipher: new AesGcmSecretCipher(new FileMasterKeyStore(path.join(dataDir, "secrets"), clock)), clock, log: (l) => lines.push(l) };
  });
  afterEach(() => {
    db.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("app.db (sau checkpoint WAL) và bản VACUUM INTO không chứa token, URL, host hay dạng mã hoá của chúng", () => {
    expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
    expect(new SaveAppAiKey(deps).save({ token: TOKEN, model: "corp/Fast-Alias@2" }, 1)).toEqual({ ok: true });

    db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    mkdirSync(path.join(dataDir, "backups"));
    const backup = path.join(dataDir, "backups", "app-test.db");
    db.raw.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);

    const masterKey = readFileSync(path.join(dataDir, "secrets", MASTER_KEY_FILE_NAME), "utf8").trim().slice("bt-master-v1:".length);
    const secrets = [TOKEN, MIDDLE, URL_, HOST].flatMap(needlesOf);
    for (const file of [path.join(dataDir, "app.db"), backup]) {
      const bytes = readFileSync(file);
      for (const needle of [...secrets, Buffer.from(masterKey, "utf8")]) expect(bytes.includes(needle), `${path.basename(file)} chứa ${needle.length} byte bí mật`).toBe(false);
      expect(bytes.includes(Buffer.from(Buffer.from(masterKey, "base64")))).toBe(false);
    }

    const rows = {
      token: (db.raw.prepare("SELECT sealed_token AS v FROM ai_key").get() as { v: string }).v,
      url: (db.raw.prepare("SELECT sealed_url AS v FROM ai_base_url").get() as { v: string }).v,
    };
    expect(rows.token.startsWith("v1:")).toBe(true);
    expect(rows.url.startsWith("v1:")).toBe(true);
    // dạng che đuôi 4 ký tự là thứ DUY NHẤT lưu rõ (token_hint)
    expect((db.raw.prepare("SELECT token_hint AS v FROM ai_key").get() as { v: string }).v).toBe("sk-…WXYZ");
  });

  it("khoá chủ chỉ nằm ở <dataDir>/secrets/ai-master.key (không ở backups/)", () => {
    new SaveAppAiKey(deps).save({ token: TOKEN, model: "m" }, 1);
    expect(readdirSync(path.join(dataDir, "secrets"))).toEqual([MASTER_KEY_FILE_NAME]);
    expect(readdirSync(dataDir).sort()).not.toContain(MASTER_KEY_FILE_NAME);
  });

  it("vòng đầy đủ trên SQLite + file khoá thật: lưu, đọc dạng che, resolve, xoá; mở lại DB vẫn resolve được", () => {
    new SaveAiBaseUrl(deps).save(`  ${URL_}/  `, 4);
    new SaveAppAiKey(deps).save({ token: TOKEN, model: "m1", authHeader: "x-api-key" }, 4);
    const view = new GetAiSettings(deps, baseUrlFingerprint).read();
    expect(view.baseUrl).toMatchObject({ state: "set", masked: "https://li…al", fingerprint: "5afb497f" });
    expect(view.appKey).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m1", authHeader: "x-api-key" });
    expect(JSON.stringify(view)).not.toContain(MIDDLE);

    db.close();
    db = openAppStorage({ path: path.join(dataDir, "app.db") });
    const reopened: AiSecretsDeps = { ...deps, repository: new SqliteAiSecretRepository(db) };
    expect(new ResolveAiCredential(reopened).resolve("app")).toEqual({ ok: true, credential: { token: TOKEN, baseUrl: URL_, model: "m1", authHeader: "x-api-key" } });
    expect(new DeleteAppAiKey(reopened, new AiProviderSetting(new SqliteSettingStore(db))).delete(4)).toEqual({ ok: true, deleted: true });
    expect(new ResolveAiCredential(reopened).resolve("app")).toEqual({ ok: false, reason: "key_not_set" });
    const all = lines.join("\n");
    for (const s of [TOKEN, MIDDLE, "WXYZ", HOST]) expect(all).not.toContain(s);
  });
});

describe("073 AC-15 key cá nhân: DB không có bản rõ, niêm phong gắn chủ key", () => {
  const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
  const TOKEN2 = "sk-user2-0123456789abcdefQRST";
  const APPTOKEN = "sk-app-0123456789abcdefAAAA";
  let dataDir: string;
  let db: Database;
  let deps: AiSecretsDeps;

  beforeEach(() => {
    dataDir = mkdtempSync(path.join(tmpdir(), "bt-rest-073-"));
    db = openAppStorage({ path: path.join(dataDir, "app.db") });
    const clock = new ControllableClock();
    deps = { repository: new SqliteAiSecretRepository(db), cipher: new AesGcmSecretCipher(new FileMasterKeyStore(path.join(dataDir, "secrets"), clock)), clock, log: () => {} };
    expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
    expect(new SaveAppAiKey(deps).save({ token: APPTOKEN, model: "app-m" }, 1)).toEqual({ ok: true });
    expect(new SaveUserAiKey(deps).save(7, { token: TOKEN1, model: "m1", authHeader: "x-api-key" })).toEqual({ ok: true });
    expect(new SaveUserAiKey(deps).save(8, { token: TOKEN2, model: "m2" })).toEqual({ ok: true });
  });
  afterEach(() => {
    db.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  const sealedOf = (owner: string) => (db.raw.prepare("SELECT sealed_token AS v FROM ai_key WHERE owner = ?").get(owner) as { v: string }).v;
  const setSealed = (owner: string, v: string) => db.raw.prepare("UPDATE ai_key SET sealed_token = ? WHERE owner = ?").run(v, owner);
  const users = () => new ResolveUserAiCredential(deps, new SharedKeyScopeSetting(new MemorySettingStore(), ["worklog"]));

  it("app.db (sau checkpoint WAL) không chứa token nào, phần giữa, kể cả dạng base64/base64url/hex", () => {
    expect(users().resolveForUser(7, "worklog")).toEqual({ ok: true, credential: { token: TOKEN1, baseUrl: URL_, model: "m1", authHeader: "x-api-key" }, keySource: "user" });
    db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const bytes = readFileSync(path.join(dataDir, "app.db"));
    for (const needle of [TOKEN1, TOKEN2, APPTOKEN, MIDDLE].flatMap(needlesOf)) expect(bytes.includes(needle), `app.db chứa ${needle.length} byte bí mật`).toBe(false);
    const owners = (db.raw.prepare("SELECT owner FROM ai_key ORDER BY owner").all() as { owner: string }[]).map((r) => r.owner);
    expect(owners).toEqual(["app", "user:7", "user:8"]);
    for (const o of owners) expect(sealedOf(o).startsWith("v1:")).toBe(true);
  });

  it("hoán đổi sealed_token giữa user:7 và user:8 → cả hai needs_reentry, resolveForUser key_needs_reentry", () => {
    const [a, b] = [sealedOf("user:7"), sealedOf("user:8")];
    setSealed("user:7", b);
    setSealed("user:8", a);
    expect(new GetUserAiKey(deps).read(7).key).toMatchObject({ state: "needs_reentry", masked: "sk-…WXYZ" });
    expect(new GetUserAiKey(deps).read(8).key).toMatchObject({ state: "needs_reentry", masked: "sk-…QRST" });
    expect(users().resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "key_needs_reentry" });
    expect(users().resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "key_needs_reentry" });
  });

  it("hoán đổi sealed_token giữa user:7 và app → cả hai needs_reentry, không ai nhận token của người kia", () => {
    const [u, app] = [sealedOf("user:7"), sealedOf("app")];
    setSealed("user:7", app);
    setSealed("app", u);
    expect(users().resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "key_needs_reentry" });
    expect(new ResolveAiCredential(deps).resolve("app")).toEqual({ ok: false, reason: "key_needs_reentry" });
    expect(new GetAiSettings(deps, baseUrlFingerprint).read().appKey).toMatchObject({ state: "needs_reentry" });
    expect(users().resolveForUser(8, "worklog")).toMatchObject({ ok: true, credential: { token: TOKEN2 }, keySource: "user" });
  });
});
