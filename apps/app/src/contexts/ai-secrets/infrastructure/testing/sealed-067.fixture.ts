/**
 * Fixture tương thích 067 (087 AC-1, AC-2). Sinh MỘT LẦN bằng code 067 (`contexts/ai-secrets/infrastructure/aes-gcm-secret-cipher.ts`,
 * `file-master-key-store.ts`) TRƯỚC khi dời sang kernel; KHÔNG được sửa sau đó: mọi thay đổi ở đây là dấu hiệu đổi định dạng/AAD.
 * Khoá chủ, IV và bản rõ là dữ liệu TỔNG HỢP (không phải key/URL thật). Chỉ dữ liệu, không import.
 */

/** Nội dung file `<dataDir>/secrets/ai-master.key` (khoá chủ 32 byte cố định `(i * 37 + 11) & 0xff`). */
export const SEALED_067_MASTER_KEY_FILE = "bt-master-v1:CzBVep/E6Q4zWH2ix+wRNluApcrvFDleg6jN8hc8YYY=\n";

export const SEALED_067_KEY_ID = "83b7a8ed";

export interface Sealed067Entry {
  readonly name: string;
  readonly field: "token" | "base_url";
  readonly owner: "app" | `user:${number}`;
  /** AAD gõ tay, đúng byte 067. */
  readonly aad: string;
  readonly plain: string;
  /** IV 12 byte (hex) đã dùng khi sinh. */
  readonly ivHex: string;
  readonly sealed: string;
}

export const SEALED_067_ENTRIES: readonly Sealed067Entry[] = [
  {
    name: "token app",
    field: "token",
    owner: "app",
    aad: "bt-ai:v1:token:app",
    plain: "sk-fixture-087-app-0123456789ABCDEF",
    ivHex: "a0a1a2a3a4a5a6a7a8a9aaab",
    sealed: "v1:83b7a8ed:oKGio6Slpqeoqaqr:0Fu4ZEwfHwxRS5pmOnuAxYNfoTCb9_UdhE4zn8GAIp8Gkf4:GM2F5-MIYWUaZTfTKuOWKg",
  },
  {
    name: "token user:7",
    field: "token",
    owner: "user:7",
    aad: "bt-ai:v1:token:user:7",
    plain: "sk-fixture-087-user7-abcdefghijKLMN",
    ivHex: "101316191c1f2225282b2e31",
    sealed: "v1:83b7a8ed:EBMWGRwfIiUoKy4x:LJ4lIaazDKU9JD1o0whiXEJxnEFHUfDCs-SEyO7rpGjrLKQ:SfLAL0SG_-YIXGEi0Jai1g",
  },
  {
    name: "base_url app",
    field: "base_url",
    owner: "app",
    aad: "bt-ai:v1:base_url:app",
    plain: "https://litellm.fixture-087.invalid/v1",
    ivHex: "f0ebe6e1dcd7d2cdc8c3beb9",
    sealed: "v1:83b7a8ed:8Ovm4dzX0s3Iw765:jx4-h5A30_ffu3BNbebZhuKm-L3wYmYV_fjzQ8_Nt3UgGRGddls:0lMw-H4agUnITDs93Odn0Q",
  },
];
