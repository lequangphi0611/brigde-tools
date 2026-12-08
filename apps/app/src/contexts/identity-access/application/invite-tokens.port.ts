/** Port: token link mời (058, D-2). */
export interface InviteTokens {
  /** Token mới: 32 byte ngẫu nhiên, base64url (43 ký tự). */
  generate(): string;
}
