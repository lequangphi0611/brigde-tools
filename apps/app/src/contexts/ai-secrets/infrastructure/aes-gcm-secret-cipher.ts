import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { MasterKeyStore } from "../application/master-key-store.port.ts";
import type { OpenResult, SealContext, SealOutcome, SecretCipher } from "../application/secret-cipher.port.ts";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

const aadOf = (c: SealContext): Buffer => Buffer.from(`bt-ai:v1:${c.field}:${c.owner}`, "utf8");

/** base64url chuẩn (đúng dạng mã hoá lại) → bytes, hoặc `null`. Chặn biến thể chỉ khác bit thừa ở ký tự cuối. */
function decodeCanonical(s: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  const b = Buffer.from(s, "base64url");
  return b.toString("base64url") === s ? b : null;
}

/**
 * AES-256-GCM (067, D-3, ADR-0040). Chuỗi lưu `v1:<keyId>:<iv b64url>:<ciphertext b64url>:<tag b64url>`,
 * AAD = `bt-ai:v1:<field>:<owner>`. `open` không ném cho ca dự kiến. Không lỗi nào chứa bản rõ.
 */
export class AesGcmSecretCipher implements SecretCipher {
  constructor(
    private readonly masterKeys: MasterKeyStore,
    private readonly random: (size: number) => Buffer = randomBytes,
  ) {}

  seal(plain: string, context: SealContext): SealOutcome {
    const ensured = this.masterKeys.ensure();
    const iv = this.random(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", ensured.key.bytes, iv);
    cipher.setAAD(aadOf(context));
    const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    const sealed = [VERSION, ensured.key.keyId, iv.toString("base64url"), ct.toString("base64url"), tag.toString("base64url")].join(":");
    return { sealed, masterKey: { keyId: ensured.key.keyId, created: ensured.created, setAside: ensured.setAside } };
  }

  open(sealed: string, context: SealContext): OpenResult {
    const parts = sealed.split(":");
    if (parts.length !== 5 || parts[0] !== VERSION) return { ok: false, reason: "unreadable" };
    const [, keyId = "", ivText = "", ctText = "", tagText = ""] = parts;
    const iv = decodeCanonical(ivText);
    const ct = decodeCanonical(ctText);
    const tag = decodeCanonical(tagText);
    if (iv === null || ct === null || tag === null || iv.length !== IV_BYTES || tag.length !== TAG_BYTES) return { ok: false, reason: "unreadable" };

    const read = this.masterKeys.read();
    if (!read.ok) return { ok: false, reason: read.reason === "missing" ? "master_key_missing" : "unreadable" };
    if (read.key.keyId !== keyId) return { ok: false, reason: "master_key_mismatch" };
    try {
      const decipher = createDecipheriv("aes-256-gcm", read.key.bytes, iv);
      decipher.setAAD(aadOf(context));
      decipher.setAuthTag(tag);
      return { ok: true, plain: Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8") };
    } catch {
      return { ok: false, reason: "unreadable" };
    }
  }
}
