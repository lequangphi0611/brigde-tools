/**
 * Dòng log `[auth]` (029, D-12). KHÔNG bao giờ chứa mật khẩu, token, cookie, chuỗi băm, và không in username đã gõ khi thất bại.
 */
export const authLine = {
  setup: (userId: number): string => `[auth] SETUP user=${userId}`,
  login: (userId: number): string => `[auth] LOGIN user=${userId}`,
  loginFail: (reason: "invalid_credentials" | "too_many_attempts", from: string): string => `[auth] LOGIN_FAIL reason=${reason} from=${from}`,
  logout: (userId: number): string => `[auth] LOGOUT user=${userId}`,
  passwordChanged: (userId: number, revoked: number): string => `[auth] PASSWORD_CHANGED user=${userId} revoked=${revoked}`,
  passwordFail: (userId: number, reason: "wrong_current_password" | "too_many_attempts"): string => `[auth] PASSWORD_FAIL user=${userId} reason=${reason}`,
  /** Link mời (058): không token, không URL, không id project. */
  inviteCreated: (inviteId: number, by: number, tools: readonly string[], projects: number, expiresAt: string | null): string =>
    `[auth] INVITE_CREATED invite=${inviteId} by=${by} tools=${tools.join(",")} projects=${projects} expires=${expiresAt ?? "never"}`,
  inviteStopped: (inviteId: number, by: number): string => `[auth] INVITE_STOPPED invite=${inviteId} by=${by}`,
  /** Khởi động: chưa có tài khoản thì kèm gợi ý mở trang thiết lập. */
  state: (accounts: number, port: number): string =>
    accounts === 0 ? `[auth] STATE setup_required — mở http://localhost:${port}/setup trên máy này` : `[auth] STATE ready accounts=${accounts}`,
};
