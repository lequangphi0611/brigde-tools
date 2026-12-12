/**
 * Port niêm phong bí mật của kernel (087, ADR-0043; định dạng và cơ chế từ 067, ADR-0040).
 * Kernel không biết tool hay context nào: loại bí mật do context chủ khai (danh sách không gian tên đang dùng ở
 * `docs/domain/ubiquitous-language.md`), kernel chỉ kiểm dạng (`sealAad`, `shared/seal-aad.ts`).
 */

/** Chuỗi đã niêm phong `v1:<keyId>:<iv>:<ct>:<tag>` (base64url chuẩn). */
export type SealedSecret = string;

/** Loại bí mật: `namespace` khớp `^[a-z][a-z0-9-]{0,31}$`, `field` khớp `^[a-z][a-z0-9_]{0,31}$` (không `:`). */
export interface SecretKind {
  readonly namespace: string;
  readonly field: string;
}

/**
 * Ngữ cảnh niêm phong, gắn vào AAD `bt-<namespace>:v1:<field>:<subject>`: hoán đổi ciphertext giữa loại hoặc giữa chủ thể
 * thì không mở được. `subject` (chủ thể bí mật): 1–128 ký tự ASCII nhìn thấy được (0x21–0x7E), được có `:` (vd `app`, `user:7`).
 */
export interface SealContext {
  readonly kind: SecretKind;
  readonly subject: string;
}

export type OpenFailure = "master_key_missing" | "master_key_mismatch" | "unreadable";

export type OpenResult = { readonly ok: true; readonly plain: string } | { readonly ok: false; readonly reason: OpenFailure };

export interface SealOutcome {
  readonly sealed: SealedSecret;
  /** Trạng thái khoá chủ lúc niêm phong (người gọi tự ghi log tạo mới/dời file bằng tiền tố của mình; kernel không log). */
  readonly masterKey: { readonly keyId: string; readonly created: boolean; readonly setAside: boolean };
}

/**
 * Port niêm phong. `open` không ném cho ca dự kiến; `seal` ném `MasterKeyStoreError` khi không có khoá chủ ghi được.
 * Ngữ cảnh sai dạng là lỗi lập trình: `seal` và `open` ném `InvalidSealContextError` (không gọi kho khoá chủ). Lỗi không chứa bản rõ.
 */
export interface SecretCipher {
  seal(plain: string, context: SealContext): SealOutcome;
  open(sealed: SealedSecret, context: SealContext): OpenResult;
}
