import { describe, expect, it } from "vitest";
import { MasterKeyStoreError, type MasterKeyStore } from "../../ports/master-key-store.port.ts";
import type { SealContext } from "../../ports/secret-cipher.port.ts";
import { InvalidSealContextError } from "../../seal-aad.ts";
import { AesGcmSecretCipher } from "./aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "./in-memory-master-key-store.ts";

const ctx = (namespace: string, field: string, subject: string): SealContext => ({ kind: { namespace, field }, subject });
const A_SECRET = ctx("test-a", "secret", "app");
const A_URL = ctx("test-a", "url", "app");

function setup() {
  const store = new InMemoryMasterKeyStore();
  return { store, cipher: new AesGcmSecretCipher(store) };
}

describe("067 AC-15 / 087 AesGcmSecretCipher (kernel)", () => {
  it("seal rồi open trả đúng bản rõ (kể cả Unicode và chuỗi rỗng)", () => {
    const { cipher } = setup();
    for (const plain of ["sk-test-0123456789abcdefWXYZ", "https://litellm.corp-test.local", "", "khoá-bí-mật-😀"]) {
      expect(cipher.open(cipher.seal(plain, A_SECRET).sealed, A_SECRET)).toEqual({ ok: true, plain });
    }
  });

  it("dạng chuỗi v1:<keyId>:<iv>:<ct>:<tag>, không chứa bản rõ, IV khác nhau mỗi lần", () => {
    const { cipher } = setup();
    const a = cipher.seal("sk-secret-value-12345", A_SECRET);
    const b = cipher.seal("sk-secret-value-12345", A_SECRET);
    expect(a.sealed).toMatch(/^v1:[0-9a-f]{8}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]+:[A-Za-z0-9_-]{22}$/);
    expect(a.sealed.split(":")[1]).toBe(a.masterKey.keyId);
    expect(a.sealed).not.toContain("secret-value");
    expect(a.sealed).not.toBe(b.sealed);
  });

  it("lần seal đầu tạo khoá chủ, lần sau không", () => {
    const { cipher } = setup();
    expect(cipher.seal("x", A_SECRET).masterKey).toMatchObject({ created: true, setAside: false });
    expect(cipher.seal("x", A_SECRET).masterKey).toMatchObject({ created: false });
  });

  it("hoán đổi chuỗi niêm phong giữa field, hoặc giữa chủ thể: không mở được, không ném", () => {
    const { cipher } = setup();
    const secret = cipher.seal("sk-test-0123456789abcdefWXYZ", A_SECRET).sealed;
    const url = cipher.seal("https://litellm.corp-test.local", A_URL).sealed;
    expect(cipher.open(secret, A_URL)).toEqual({ ok: false, reason: "unreadable" });
    expect(cipher.open(url, A_SECRET)).toEqual({ ok: false, reason: "unreadable" });
    expect(cipher.open(secret, ctx("test-a", "secret", "user:5"))).toEqual({ ok: false, reason: "unreadable" });
  });

  it("087 AC-3 loại bí mật hoặc chủ thể khác: mọi lần mở trả unreadable, không ném, không trả bản rõ", () => {
    const { cipher } = setup();
    const base = ctx("test-a", "secret", "user:7");
    const sealed = cipher.seal("pat-0123456789abcdef", base).sealed;
    for (const other of [ctx("test-b", "secret", "user:7"), ctx("test-a", "other", "user:7"), ctx("test-a", "secret", "user:8"), ctx("test-a", "secret", "user:7:x")]) {
      expect(cipher.open(sealed, other)).toEqual({ ok: false, reason: "unreadable" });
    }
    expect(cipher.open(sealed, base)).toEqual({ ok: true, plain: "pat-0123456789abcdef" });
  });

  it("087 AC-4 ngữ cảnh sai dạng: seal ném InvalidSealContextError, không gọi ensure (không tạo khoá chủ), thông điệp không chứa bản rõ", () => {
    let ensured = 0;
    const store = new InMemoryMasterKeyStore();
    const spy: MasterKeyStore = { read: () => store.read(), ensure: () => (ensured++, store.ensure()) };
    const cipher = new AesGcmSecretCipher(spy);
    for (const bad of [ctx("", "secret", "app"), ctx("Test-a", "secret", "app"), ctx("test-a", "se:cret", "app"), ctx("test-a", "se-cret", "app"), ctx("test-a", "secret", "user 7"), ctx("test-a", "secret", "a".repeat(129))]) {
      try {
        cipher.seal("sk-top-secret-0123456789", bad);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(InvalidSealContextError);
        expect((e as Error).message).not.toContain("secret-0123");
      }
    }
    expect(ensured).toBe(0);
    expect(store.read()).toEqual({ ok: false, reason: "missing" });
  });

  it("087 AC-4 ngữ cảnh sai dạng: open ném InvalidSealContextError (không phải OpenResult), kể cả với chuỗi hỏng", () => {
    const { cipher } = setup();
    const sealed = cipher.seal("sk-top-secret-0123456789", A_SECRET).sealed;
    expect(() => cipher.open(sealed, ctx("test-a", "secret", ""))).toThrow(InvalidSealContextError);
    expect(() => cipher.open("garbage", ctx("test a", "secret", "app"))).toThrow(InvalidSealContextError);
  });

  it("đổi một ký tự trong iv, ciphertext hoặc tag: không mở được", () => {
    const { cipher } = setup();
    const parts = cipher.seal("sk-test-0123456789abcdefWXYZ", A_SECRET).sealed.split(":");
    for (const i of [2, 3, 4]) {
      const p = [...parts];
      const s = p[i] as string;
      for (const pos of [0, s.length - 1]) {
        p[i] = `${s.slice(0, pos)}${s[pos] === "A" ? "B" : "A"}${s.slice(pos + 1)}`;
        expect(cipher.open(p.join(":"), A_SECRET)).toMatchObject({ ok: false });
      }
    }
  });

  it("chuỗi hỏng hình dạng: unreadable", () => {
    const { cipher } = setup();
    cipher.seal("x", A_SECRET);
    for (const bad of ["", "plain", "v2:a:b:c:d", "v1:a:b:c", "v1:k:!!:@@:##", "sk-test-0123456789abcdefWXYZ"]) {
      expect(cipher.open(bad, A_SECRET)).toEqual({ ok: false, reason: "unreadable" });
    }
  });

  it("mất khoá chủ: master_key_missing; khoá chủ khác: master_key_mismatch; khoá chủ hỏng: unreadable", () => {
    const { store, cipher } = setup();
    const sealed = cipher.seal("sk-test-0123456789abcdefWXYZ", A_SECRET).sealed;
    store.lose();
    expect(cipher.open(sealed, A_SECRET)).toEqual({ ok: false, reason: "master_key_missing" });
    store.corrupt();
    expect(cipher.open(sealed, A_SECRET)).toEqual({ ok: false, reason: "unreadable" });
    store.replaceWithOtherKey();
    expect(cipher.open(sealed, A_SECRET)).toEqual({ ok: false, reason: "master_key_mismatch" });
  });

  it("lỗi từ kho khoá chủ khi seal không chứa bản rõ", () => {
    const failing = { read: () => ({ ok: false as const, reason: "missing" as const }), ensure: () => { throw new MasterKeyStoreError("EACCES"); } };
    const cipher = new AesGcmSecretCipher(failing);
    try {
      cipher.seal("sk-top-secret-0123456789", A_SECRET);
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain("secret");
      expect((e as MasterKeyStoreError).code).toBe("EACCES");
    }
  });
});
