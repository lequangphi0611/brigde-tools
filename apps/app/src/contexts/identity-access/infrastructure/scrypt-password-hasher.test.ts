import { readFileSync } from "node:fs";
import { scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "./scrypt-password-hasher.ts";

const FORMAT = /^scrypt\$N=32768,r=8,p=1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

describe("029 AC-3 ScryptPasswordHasher (node:crypto thật)", () => {
  const hasher = new ScryptPasswordHasher();

  it("hai lần băm khác nhau (salt), đúng định dạng; verify đúng/sai", async () => {
    const a = await hasher.hash("mat-khau-dung-1");
    const b = await hasher.hash("mat-khau-dung-1");
    expect(a).not.toBe(b);
    expect(a).toMatch(FORMAT);
    expect(b).toMatch(FORMAT);
    expect(await hasher.verify("mat-khau-dung-1", a)).toBe(true);
    expect(await hasher.verify("mat-khau-dung-2", a)).toBe(false);
  });

  it("chuỗi hỏng hoặc tham số lạ → false, không ném", async () => {
    const good = await hasher.hash("mat-khau-dung-1");
    const [, , salt, hash] = good.split("$");
    for (const bad of [
      "",
      "garbage",
      "scrypt$N=32768,r=8,p=1$x",
      `scrypt$N=32768,r=8,p=1$${salt}$`,
      `scrypt$N=32768,r=8,p=1$${salt}$AAAA`,
      `bcrypt$N=32768,r=8,p=1$${salt}$${hash}`,
      `scrypt$N=3,r=8,p=1$${salt}$${hash}`,
      `scrypt$N=1073741824,r=8,p=1$${salt}$${hash}`,
      `scrypt$N=32768,r=0,p=1$${salt}$${hash}`,
      `scrypt$N=32768,r=8,p=99$${salt}$${hash}`,
      `scrypt$N=abc,r=8,p=1$${salt}$${hash}`,
    ]) {
      expect(await hasher.verify("mat-khau-dung-1", bad)).toBe(false);
    }
  });

  it("tham số đọc từ chuỗi: băm N=1024 vẫn verify đúng bằng hasher N mặc định", async () => {
    const cheap = new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS);
    const stored = await cheap.hash("mat-khau-dung-1");
    expect(stored).toContain("scrypt$N=1024,r=8,p=1$");
    expect(await hasher.verify("mat-khau-dung-1", stored)).toBe(true);
    expect(await hasher.verify("sai-mat-khau-1", stored)).toBe(false);
  });

  it("khớp với scrypt tham chiếu (không tự chế KDF)", async () => {
    const stored = await hasher.hash("mat-khau-dung-1");
    const [, , salt, hash] = stored.split("$");
    const ref = scryptSync("mat-khau-dung-1", Buffer.from(salt ?? "", "base64"), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    expect(ref.toString("base64")).toBe(hash);
  });

  it("nguồn không gọi scryptSync và chỉ import node:crypto", () => {
    const src = readFileSync(new URL("./scrypt-password-hasher.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/scryptSync/);
    expect([...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(["node:crypto", "../application/password-hasher.port.ts"]);
  });
});
