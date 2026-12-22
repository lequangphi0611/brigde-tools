/**
 * Dòng log `[auth]` (029, D-12). KHÔNG bao giờ chứa mật khẩu, token, cookie, chuỗi băm, và không in username đã gõ khi thất bại.
 */
export const authLine = {
  setup: (userId: number): string => `[auth] SETUP user=${userId}`,
  login: (userId: number, mustChange = false): string => `[auth] LOGIN user=${userId}${mustChange ? " must_change=1" : ""}`,
  loginFail: (reason: "invalid_credentials" | "too_many_attempts" | "account_locked", from: string): string => `[auth] LOGIN_FAIL reason=${reason} from=${from}`,
  logout: (userId: number): string => `[auth] LOGOUT user=${userId}`,
  passwordChanged: (userId: number, revoked: number, forced = false): string => `[auth] PASSWORD_CHANGED user=${userId} revoked=${revoked}${forced ? " forced=1" : ""}`,
  /** Chỉ harness fake (060): không in mật khẩu tạm. */
  passwordReset: (userId: number, revoked: number): string => `[auth] PASSWORD_RESET user=${userId} by=harness revoked=${revoked}`,
  /** Màn Thành viên (033): không mật khẩu tạm. */
  passwordResetBy: (userId: number, by: number, revoked: number): string => `[auth] PASSWORD_RESET user=${userId} by=${by} revoked=${revoked}`,
  /** Màn Thành viên (033): chỉ id, không username, không id project. */
  memberAccessSet: (userId: number, by: number, tools: readonly string[], projects: number): string =>
    `[auth] MEMBER_ACCESS_SET user=${userId} by=${by} tools=${tools.length > 0 ? tools.join(",") : "-"} projects=${projects}`,
  /** Cấp thêm quyền (131): một dòng mỗi người được thêm; chỉ id người và số board mới, không id board. */
  memberAccessAdded: (userId: number, by: number, tool: string, projects: number): string => `[auth] MEMBER_ACCESS_ADDED user=${userId} by=${by} tool=${tool} projects=${projects}`,
  accountLocked: (userId: number, by: number, revoked: number): string => `[auth] ACCOUNT_LOCKED user=${userId} by=${by} revoked=${revoked}`,
  accountUnlocked: (userId: number, by: number): string => `[auth] ACCOUNT_UNLOCKED user=${userId} by=${by}`,
  usernameChanged: (userId: number, by: number): string => `[auth] USERNAME_CHANGED user=${userId} by=${by}`,
  /** Đổi vai trò (062): chỉ id và vai trò, không số quyền bị xoá. */
  roleChanged: (userId: number, by: number, from: "admin" | "member", to: "admin" | "member"): string => `[auth] ROLE_CHANGED user=${userId} by=${by} from=${from} to=${to}`,
  passwordFail: (userId: number, reason: "wrong_current_password" | "too_many_attempts"): string => `[auth] PASSWORD_FAIL user=${userId} reason=${reason}`,
  /** Link mời (058): không token, không URL, không id project. */
  inviteCreated: (inviteId: number, by: number, tools: readonly string[], projects: number, expiresAt: string | null): string =>
    `[auth] INVITE_CREATED invite=${inviteId} by=${by} tools=${tools.join(",")} projects=${projects} expires=${expiresAt ?? "never"}`,
  inviteStopped: (inviteId: number, by: number): string => `[auth] INVITE_STOPPED invite=${inviteId} by=${by}`,
  /** Tạo tài khoản qua link mời (059): không token, không URL, không username đã gõ, không id project. */
  inviteSignup: (userId: number, inviteId: number, tools: readonly string[], projects: number, from: string): string =>
    `[auth] INVITE_SIGNUP user=${userId} invite=${inviteId} tools=${tools.join(",")} projects=${projects} from=${from}`,
  inviteSignupFail: (reason: "unknown" | "stopped" | "expired" | "template_invalid" | "username_taken" | "too_many_attempts", inviteId: number | null, from: string): string =>
    `[auth] INVITE_SIGNUP_FAIL reason=${reason} invite=${inviteId ?? "-"} from=${from}`,
  /** Khởi động: chưa có tài khoản thì kèm gợi ý mở trang thiết lập. */
  state: (accounts: number, port: number): string =>
    accounts === 0 ? `[auth] STATE setup_required — mở http://localhost:${port}/setup trên máy này` : `[auth] STATE ready accounts=${accounts}`,
};
