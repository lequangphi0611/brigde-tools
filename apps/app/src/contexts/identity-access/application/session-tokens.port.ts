/** Port: token phiên (029, D-4). Token chỉ ở cookie; DB chỉ giữ băm. */
export interface SessionTokens {
  /** Token mới (32 byte ngẫu nhiên, base64url) kèm băm để lưu. */
  generate(): { readonly token: string; readonly tokenHash: string };
  /** sha256 hex của token. */
  hash(token: string): string;
}
