import type { AiKeyOwner, SealedSecret } from "../domain/ai-key.ts";
import type { MasterKeyEnsured } from "./master-key-store.port.ts";

/** Ngữ cảnh gắn vào AAD: hoán đổi ciphertext giữa trường hoặc giữa chủ thì không mở được. Base URL có `owner = "app"`. */
export interface SealContext {
  readonly field: "token" | "base_url";
  readonly owner: AiKeyOwner;
}

export type OpenFailure = "master_key_missing" | "master_key_mismatch" | "unreadable";

export type OpenResult = { readonly ok: true; readonly plain: string } | { readonly ok: false; readonly reason: OpenFailure };

export interface SealOutcome {
  readonly sealed: SealedSecret;
  /** Trạng thái khoá chủ lúc niêm phong (để application ghi log tạo mới/dời file). */
  readonly masterKey: MasterKeyEnsured;
}

/** Port niêm phong. `open` không ném cho ca dự kiến; `seal` ném `MasterKeyStoreError` khi không có khoá chủ ghi được. Lỗi không chứa bản rõ. */
export interface SecretCipher {
  seal(plain: string, context: SealContext): SealOutcome;
  open(sealed: SealedSecret, context: SealContext): OpenResult;
}
