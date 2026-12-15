import type { AiKeyOwner, SealedSecret, StoredAiKey } from "../../domain/ai-key.ts";
import type { AiSecretRepository, StoredAiBaseUrl } from "../ai-secret-repository.port.ts";
import { MasterKeyStoreError } from "../../../../shared/ports/master-key-store.port.ts";
import type { OpenResult, SealContext, SealOutcome, SecretCipher } from "../../../../shared/ports/secret-cipher.port.ts";
import { sealAad } from "../../../../shared/seal-aad.ts";

/** Đồ giả cho unit test use case của Kho bí mật AI (067/068). Chỉ test dùng. */

export class FakeRepo implements AiSecretRepository {
  base: StoredAiBaseUrl | null = null;
  keys = new Map<string, StoredAiKey>();
  baseUrl() {
    return this.base;
  }
  saveBaseUrl(sealedUrl: SealedSecret, at: string, by: number | null) {
    this.base = { sealedUrl, updatedAt: at, updatedBy: by };
  }
  keyOf(owner: AiKeyOwner) {
    return this.keys.get(owner) ?? null;
  }
  saveKey(r: StoredAiKey) {
    this.keys.set(r.owner, r);
  }
  deleteKey(owner: AiKeyOwner) {
    return this.keys.delete(owner);
  }
}

/** Cipher giả: "niêm phong" = gắn keyId + AAD của ngữ cảnh (kernel `sealAad`, ném khi sai dạng như cipher thật); khoá chủ điều khiển được. */
export class FakeCipher implements SecretCipher {
  keyId: string | null = "K1";
  failOnSeal: string | null = null;
  private n = 1;
  lose() {
    this.keyId = null;
  }
  seal(plain: string, ctx: SealContext): SealOutcome {
    if (this.failOnSeal) throw new MasterKeyStoreError(this.failOnSeal);
    const created = this.keyId === null;
    if (created) this.keyId = `K${++this.n}`;
    return { sealed: `v1:${this.keyId}:${encodeURIComponent(sealAad(ctx))}:${plain}`, masterKey: { keyId: this.keyId as string, created, setAside: false } };
  }
  open(sealed: SealedSecret, ctx: SealContext): OpenResult {
    const aad = encodeURIComponent(sealAad(ctx));
    const [, id, sealedAad, ...rest] = sealed.split(":");
    if (this.keyId === null) return { ok: false, reason: "master_key_missing" };
    if (id !== this.keyId) return { ok: false, reason: "master_key_mismatch" };
    if (sealedAad !== aad) return { ok: false, reason: "unreadable" };
    return { ok: true, plain: rest.join(":") };
  }
}

/** `SettingStore` trong bộ nhớ (071: setting `ai.provider`). */
export class FakeSettings {
  values = new Map<string, string>();
  get(key: string) {
    return this.values.get(key) ?? null;
  }
  set(key: string, value: string) {
    this.values.set(key, value);
  }
  delete(key: string) {
    this.values.delete(key);
  }
}
