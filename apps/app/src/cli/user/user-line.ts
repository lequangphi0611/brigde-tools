import type { AccountSummary } from "../../contexts/identity-access/application/list-accounts.ts";
import { formatLocalTime } from "../service/domain/format-local-time.ts";

export type UserLevel = "OK" | "FAIL" | "INFO" | "CANCEL" | "TEMP_PASSWORD";

/** Dòng kết quả `[user] <LEVEL> <phần…>` (060). Phần rỗng/undefined bị bỏ. Không bao giờ chứa hash hay token. */
export function formatUserLine(level: UserLevel, ...parts: readonly (string | undefined)[]): string {
  return ["[user]", level, ...parts.filter((p): p is string => p !== undefined && p !== "")].join(" ");
}

/** `[user] db=<đường dẫn>`: DB đang dùng (in trước kết quả để chạy nhầm dataDir lộ ngay). */
export const userDbLine = (dbFile: string): string => `[user] db=${dbFile}`;

/** Một dòng tài khoản của `user list` (giờ địa phương theo `tzOffsetMinutes`). */
export function userAccountRow(a: AccountSummary, tzOffsetMinutes: number): string {
  const last = a.lastLoginAt === null ? "never" : formatLocalTime(a.lastLoginAt, tzOffsetMinutes);
  return `  id=${a.id} username=${a.username} role=${a.role} must_change=${a.mustChangePassword ? "yes" : "no"} locked=${a.lockedAt !== null ? "yes" : "no"} sessions=${a.activeSessions} last_login=${last} created=${formatLocalTime(a.createdAt, tzOffsetMinutes)}`;
}

export const temporaryPasswordLine = (password: string): string => `[user] TEMP_PASSWORD ${password}`;

export const RESET_HINT_LINE =
  "[user] INFO Đăng nhập bằng mật khẩu tạm này, app sẽ buộc đặt mật khẩu mới ngay. Nếu vừa đăng nhập sai nhiều lần có thể bị chặn tới 15 phút (hoặc chạy bridge-tools.cmd restart).";
