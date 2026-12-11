import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MasterKeyStoreError } from "../application/master-key-store.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { AesGcmSecretCipher } from "./aes-gcm-secret-cipher.ts";
import { FileMasterKeyStore, MASTER_KEY_FILE_NAME } from "./file-master-key-store.ts";

describe("067 AC-13 FileMasterKeyStore (file thật, thư mục tạm)", () => {
  let root: string;
  let dir: string;
  let clock: ControllableClock;
  let store: FileMasterKeyStore;
  const file = () => path.join(dir, MASTER_KEY_FILE_NAME);

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "bt-mk-"));
    dir = path.join(root, "secrets");
    clock = new ControllableClock();
    store = new FileMasterKeyStore(dir, clock);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("chưa có file: read = missing, không tạo gì", () => {
    expect(store.read()).toEqual({ ok: false, reason: "missing" });
    expect(() => readdirSync(dir)).toThrow();
  });

  it("ensure tạo lười: 32 byte, mode 0600 (POSIX), lần sau trả cùng khoá và không ghi đè", () => {
    const a = store.ensure();
    expect(a).toMatchObject({ created: true, setAside: false });
    expect(a.key.bytes.length).toBe(32);
    expect(a.key.keyId).toMatch(/^[0-9a-f]{8}$/);
    if (process.platform !== "win32") expect(statSync(file()).mode & 0o777).toBe(0o600);
    const before = readFileSync(file(), "utf8");
    const b = store.ensure();
    expect(b).toMatchObject({ created: false, setAside: false });
    expect(b.key.keyId).toBe(a.key.keyId);
    expect(readFileSync(file(), "utf8")).toBe(before);
    expect(store.read()).toMatchObject({ ok: true, key: { keyId: a.key.keyId } });
  });

  it("đọc mỗi lần: khôi phục file khoá từ bản sao có hiệu lực ngay", () => {
    store.ensure();
    const original = readFileSync(file(), "utf8");
    const cipher = new AesGcmSecretCipher(store);
    const sealed = cipher.seal("sk-test-0123456789abcdefWXYZ", { field: "token", owner: "app" }).sealed;
    rmSync(file());
    expect(cipher.open(sealed, { field: "token", owner: "app" })).toEqual({ ok: false, reason: "master_key_missing" });
    writeFileSync(file(), original);
    expect(cipher.open(sealed, { field: "token", owner: "app" })).toMatchObject({ ok: true });
  });

  it.each([
    ["rác", "hello world"],
    ["rỗng", ""],
    ["thiếu tiền tố", Buffer.alloc(32, 1).toString("base64")],
    ["sai độ dài", `bt-master-v1:${Buffer.alloc(16, 1).toString("base64")}`],
    ["base64 hỏng", "bt-master-v1:!!!"],
  ])("file sai định dạng (%s): read = invalid; ensure dời sang .invalid-<giờ>, không xoá, tạo khoá mới", (_n, content) => {
    store.ensure();
    writeFileSync(file(), content);
    expect(store.read()).toEqual({ ok: false, reason: "invalid" });
    clock.set("2026-12-10T08:09:10.123Z");
    const r = store.ensure();
    expect(r).toMatchObject({ created: true, setAside: true });
    const names = readdirSync(dir).sort();
    expect(names).toEqual([MASTER_KEY_FILE_NAME, `${MASTER_KEY_FILE_NAME}.invalid-20261210T080910Z`]);
    expect(readFileSync(path.join(dir, names[1] as string), "utf8")).toBe(content);
    expect(store.read()).toMatchObject({ ok: true, key: { keyId: r.key.keyId } });
  });

  it("hai lần dời trong cùng một giây không ghi đè file đã dời", () => {
    for (const content of ["bad-1", "bad-2"]) {
      store.ensure();
      writeFileSync(file(), content);
      store.ensure();
    }
    const invalid = readdirSync(dir).filter((n) => n.includes(".invalid-"));
    expect(invalid.map((n) => readFileSync(path.join(dir, n), "utf8")).sort()).toEqual(["bad-1", "bad-2"]);
  });

  it("file khoá hợp lệ khác (K2): dùng tiếp, không dời; niêm phong bằng K1 → master_key_mismatch", () => {
    const cipher = new AesGcmSecretCipher(store);
    const ctx = { field: "token", owner: "app" } as const;
    const sealed = cipher.seal("sk-test-0123456789abcdefWXYZ", ctx).sealed;
    const other = new FileMasterKeyStore(path.join(root, "other"), clock);
    other.ensure();
    writeFileSync(file(), readFileSync(path.join(root, "other", MASTER_KEY_FILE_NAME)));
    expect(cipher.open(sealed, ctx)).toEqual({ ok: false, reason: "master_key_mismatch" });
    expect(store.ensure()).toMatchObject({ created: false, setAside: false });
    expect(readdirSync(dir)).toEqual([MASTER_KEY_FILE_NAME]);
  });

  it("không ghi được (đường dẫn là file): ném MasterKeyStoreError chỉ có mã, không lộ đường dẫn", () => {
    writeFileSync(path.join(root, "blocker"), "x");
    const bad = new FileMasterKeyStore(path.join(root, "blocker", "secrets"), clock);
    try {
      bad.ensure();
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(MasterKeyStoreError);
      expect((e as Error).message).not.toContain(root);
    }
  });
});
