import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { MOVE_KDF, SEAL_OVERHEAD_BYTES } from "../../domain/move-package.ts";
import { MovePackageCorruptError } from "../../move-package.port.ts";

/** File niêm phong của gói chuyển máy (180, ADR-0076): `nonce (12) | bản mã | tag (16)`, AES-256-GCM. */

const ALGORITHM = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const CHUNK_BYTES = 1024 * 1024;
const FILE_MODE = 0o600;

/** Suy khoá từ mật khẩu gói. Mật khẩu chuẩn hoá NFC: dấu tiếng Việt gõ trên Windows và macOS có thể khác dạng. */
export type DeriveKey = (passphrase: string, salt: Uint8Array) => Promise<Buffer>;

export const deriveMoveKey: DeriveKey = (passphrase, salt) =>
  new Promise((resolve, reject) => {
    const { N, r, p } = MOVE_KDF;
    // Node mặc định giới hạn 32 MiB; tham số này cần 128 MiB.
    scrypt(passphrase.normalize("NFC"), salt, 32, { N, r, p, maxmem: 256 * N * r }, (e, key) => (e ? reject(e) : resolve(key)));
  });

export function sealBytes(plain: Uint8Array, key: Uint8Array, aad: string): Buffer {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(aad, "utf8"));
  return Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

/** Không xác thực được → `null`. */
export function openBytes(sealed: Uint8Array, key: Uint8Array, aad: string): Buffer | null {
  if (sealed.length < SEAL_OVERHEAD_BYTES) return null;
  const decipher = createDecipheriv(ALGORITHM, key, sealed.subarray(0, NONCE_BYTES), { authTagLength: TAG_BYTES }).setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
  const plain = decipher.update(sealed.subarray(NONCE_BYTES, sealed.length - TAG_BYTES));
  try {
    return Buffer.concat([plain, decipher.final()]);
  } catch {
    return null;
  }
}

/** Niêm phong theo luồng ra file mới (không ghi đè). Trả cỡ bản rõ đã đọc. */
export async function sealFile(from: string, to: string, key: Uint8Array, aad: string): Promise<number> {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(aad, "utf8"));
  const out = fs.createWriteStream(to, { flags: "wx", mode: FILE_MODE, flush: true });
  let size = 0;
  await pipeline(
    fs.createReadStream(from, { highWaterMark: CHUNK_BYTES }),
    async function* (source: AsyncIterable<Buffer>) {
      yield nonce;
      for await (const chunk of source) {
        size += chunk.length;
        yield cipher.update(chunk);
      }
      yield cipher.final();
      yield cipher.getAuthTag();
    },
    out,
  );
  return size;
}

/**
 * Mở theo luồng ra file mới (0600, không ghi đè). Bản rõ có mặt trên đĩa trước khi xác thực xong: người gọi chỉ dùng file khi hàm hoàn tất,
 * và phải xoá nó khi hàm ném.
 */
export async function openFile(from: string, to: string, key: Uint8Array, aad: string): Promise<void> {
  const source = await fs.promises.open(from, "r");
  try {
    const { size } = await source.stat();
    if (size < SEAL_OVERHEAD_BYTES) throw new MovePackageCorruptError();
    const nonce = Buffer.alloc(NONCE_BYTES);
    const tag = Buffer.alloc(TAG_BYTES);
    await source.read(nonce, 0, NONCE_BYTES, 0);
    await source.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
    const decipher = createDecipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    const out = fs.createWriteStream(to, { flags: "wx", mode: FILE_MODE, flush: true });
    // Lỗi mở file ra phải lộ trước khi đọc, kể cả khi phần rỗng.
    await once(out, "open");
    const end = size - TAG_BYTES - 1;
    await pipeline(async function* () {
      if (end >= NONCE_BYTES) {
        for await (const chunk of source.createReadStream({ start: NONCE_BYTES, end, highWaterMark: CHUNK_BYTES, autoClose: false })) yield decipher.update(chunk as Buffer);
      }
      let last: Buffer;
      try {
        last = decipher.final();
      } catch {
        throw new MovePackageCorruptError();
      }
      yield last;
    }, out);
  } finally {
    await source.close();
  }
}
