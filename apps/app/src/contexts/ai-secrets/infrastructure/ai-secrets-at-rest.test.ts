import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { DeleteAppAiKey, GetAiSettings, ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "../application/ai-secrets.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { AiProviderSetting } from "../application/ai-provider-setting.ts";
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
