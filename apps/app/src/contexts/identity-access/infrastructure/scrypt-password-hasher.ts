import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { PasswordHasher } from "../application/password-hasher.port.ts";

export interface ScryptParams {
  readonly N: number;
  readonly r: number;
  readonly p: number;
}

/** Tham số mặc định (029, D-3). */
export const DEFAULT_SCRYPT_PARAMS: ScryptParams = { N: 2 ** 15, r: 8, p: 1 };
/** Tham số rẻ cho nhánh fake (e2e nhanh). */
export const CHEAP_SCRYPT_PARAMS: ScryptParams = { N: 2 ** 10, r: 8, p: 1 };

const SALT_BYTES = 16;
const KEY_BYTES = 64;
const MAXMEM = 64 * 1024 * 1024;
/** Cận khi đọc tham số từ chuỗi lưu: chuỗi lạ không được ép tốn bộ nhớ/CPU quá mức. */
const MAX_N = 2 ** 15;
const MAX_R = 8;
const MAX_P = 4;

function scryptAsync(password: string, salt: Buffer, params: ScryptParams, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, { N: params.N, r: params.r, p: params.p, maxmem: MAXMEM }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

/** `scrypt$N=…,r=…,p=…$<salt b64>$<hash b64>` → các phần, hoặc `null` nếu hỏng / tham số lạ. */
function parseStored(stored: string): { params: ScryptParams; salt: Buffer; hash: Buffer } | null {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "scrypt") return null;
  const m = /^N=(\d{1,9}),r=(\d{1,3}),p=(\d{1,3})$/.exec(parts[1] ?? "");
  if (!m) return null;
  const params: ScryptParams = { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) };
  if (!isPowerOfTwo(params.N) || params.N > MAX_N || params.r < 1 || params.r > MAX_R || params.p < 1 || params.p > MAX_P) return null;
  const salt = Buffer.from(parts[2] ?? "", "base64");
  const hash = Buffer.from(parts[3] ?? "", "base64");
  if (salt.length < 8 || hash.length !== KEY_BYTES) return null;
  return { params, salt, hash };
}

/** `PasswordHasher` bằng `crypto.scrypt` bất đồng bộ của node:crypto (029, D-3). */
export class ScryptPasswordHasher implements PasswordHasher {
  constructor(private readonly params: ScryptParams = DEFAULT_SCRYPT_PARAMS) {}

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const key = await scryptAsync(password, salt, this.params, KEY_BYTES);
    const { N, r, p } = this.params;
    return `scrypt$N=${N},r=${r},p=${p}$${salt.toString("base64")}$${key.toString("base64")}`;
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const parsed = parseStored(stored);
    if (!parsed) return false;
    try {
      const key = await scryptAsync(password, parsed.salt, parsed.params, KEY_BYTES);
      return timingSafeEqual(key, parsed.hash);
    } catch {
      return false;
    }
  }
}
