import { createDecipheriv } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SealContext } from "../../../shared/ports/secret-cipher.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { BASE_URL_CONTEXT, tokenContext } from "../application/ai-secrets.ts";
import { AesGcmSecretCipher } from "../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { FileMasterKeyStore, MASTER_KEY_FILE_NAME } from "../../../shared/infrastructure/secrets/file-master-key-store.ts";
import { SEALED_067_ENTRIES, SEALED_067_KEY_ID, SEALED_067_MASTER_KEY_FILE, type Sealed067Entry } from "./testing/sealed-067.fixture.ts";

/** Ngữ cảnh AI của một mục fixture, dựng bằng đúng hàm mà Kho bí mật AI dùng. */
const contextOf = (e: Sealed067Entry) => (e.field === "base_url" ? BASE_URL_CONTEXT : tokenContext(e.owner));

describe("087 tương thích dữ liệu niêm phong 067 (fixture sinh trước khi dời)", () => {
  let root: string;
  let dir: string;
  let store: FileMasterKeyStore;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "bt-067c-"));
    dir = path.join(root, "secrets");
    mkdirSync(dir);
    writeFileSync(path.join(dir, MASTER_KEY_FILE_NAME), SEALED_067_MASTER_KEY_FILE);
    store = new FileMasterKeyStore(dir, new ControllableClock());
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("fixture đủ ba mục: token app, token user:7, base URL app; ngữ cảnh base URL là app", () => {
    expect(SEALED_067_ENTRIES.map((e) => e.name)).toEqual(["token app", "token user:7", "base_url app"]);
    for (const e of SEALED_067_ENTRIES) if (e.field === "base_url") expect(e.owner).toBe("app");
  });

  it("AC-1 mở được cả ba chuỗi fixture với ngữ cảnh AI; keyId đọc từ file bằng keyId fixture; không tạo/đổi file khoá", () => {
    const read = store.read();
    expect(read).toMatchObject({ ok: true, key: { keyId: SEALED_067_KEY_ID } });
    const cipher = new AesGcmSecretCipher(store);
    for (const e of SEALED_067_ENTRIES) expect(cipher.open(e.sealed, contextOf(e)), e.name).toEqual({ ok: true, plain: e.plain });
    expect(readdirSync(dir)).toEqual([MASTER_KEY_FILE_NAME]);
    expect(readFileSync(path.join(dir, MASTER_KEY_FILE_NAME), "utf8")).toBe(SEALED_067_MASTER_KEY_FILE);
  });

  it("AC-2 niêm phong lại với IV cố định ra đúng từng ký tự chuỗi fixture (an toàn khi rollback)", () => {
    for (const e of SEALED_067_ENTRIES) {
      const cipher = new AesGcmSecretCipher(store, () => Buffer.from(e.ivHex, "hex"));
      const out = cipher.seal(e.plain, contextOf(e));
      expect(out.sealed, e.name).toBe(e.sealed);
      expect(out.masterKey).toEqual({ keyId: SEALED_067_KEY_ID, created: false, setAside: false });
    }
  });

  it("AC-2 giải mã độc lập bằng node:crypto với AAD gõ tay ra đúng bản rõ", () => {
    expect(SEALED_067_ENTRIES.map((e) => e.aad)).toEqual(["bt-ai:v1:token:app", "bt-ai:v1:token:user:7", "bt-ai:v1:base_url:app"]);
    const key = Buffer.from(SEALED_067_MASTER_KEY_FILE.trim().slice("bt-master-v1:".length), "base64");
    for (const e of SEALED_067_ENTRIES) {
      const [version, keyId, iv = "", ct = "", tag = ""] = e.sealed.split(":");
      expect([version, keyId, Buffer.from(iv, "base64url").toString("hex")]).toEqual(["v1", SEALED_067_KEY_ID, e.ivHex]);
      const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      d.setAAD(Buffer.from(e.aad, "utf8"));
      d.setAuthTag(Buffer.from(tag, "base64url"));
      expect(Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8"), e.name).toBe(e.plain);
    }
  });

  const TEST_A_USER7: SealContext = { kind: { namespace: "test-a", field: "secret" }, subject: "user:7" };

  it("087 AC-3 chéo loại với AI: token AI chủ user:7 mở bằng loại test-a, và ngược lại, đều unreadable", () => {
    const cipher = new AesGcmSecretCipher(store);
    const aiUser7 = SEALED_067_ENTRIES.find((e) => e.name === "token user:7") as Sealed067Entry;
    expect(cipher.open(aiUser7.sealed, TEST_A_USER7)).toEqual({ ok: false, reason: "unreadable" });
    const other = cipher.seal(aiUser7.plain, TEST_A_USER7).sealed;
    expect(cipher.open(other, tokenContext("user:7"))).toEqual({ ok: false, reason: "unreadable" });
    expect(cipher.open(other, TEST_A_USER7)).toEqual({ ok: true, plain: aiUser7.plain });
  });

  it("087 AC-5 giá trị AI và loại test-a dùng chung một khoá chủ; mất khoá → cả hai missing; khoá mới → AI cũ mismatch", () => {
    const cipher = new AesGcmSecretCipher(store);
    const other = cipher.seal("pat-of-kind-a", TEST_A_USER7);
    expect(other.masterKey).toEqual({ keyId: SEALED_067_KEY_ID, created: false, setAside: false });
    expect(readdirSync(dir)).toEqual([MASTER_KEY_FILE_NAME]);
    rmSync(path.join(dir, MASTER_KEY_FILE_NAME));
    const ai = SEALED_067_ENTRIES[0] as Sealed067Entry;
    expect(cipher.open(ai.sealed, contextOf(ai))).toEqual({ ok: false, reason: "master_key_missing" });
    expect(cipher.open(other.sealed, TEST_A_USER7)).toEqual({ ok: false, reason: "master_key_missing" });
    expect(cipher.seal("pat-of-kind-a-2", TEST_A_USER7).masterKey.created).toBe(true);
    for (const e of SEALED_067_ENTRIES) expect(cipher.open(e.sealed, contextOf(e)), e.name).toEqual({ ok: false, reason: "master_key_mismatch" });
    expect(readdirSync(dir)).toEqual([MASTER_KEY_FILE_NAME]);
  });
});
