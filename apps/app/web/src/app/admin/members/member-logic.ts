import { formatTime } from "../../../shared/lib/format-time.ts";
import { USERNAME_RULE } from "../../identity/identity-copy.ts";
import type { GrantableToolDto } from "../invites/api.ts";
import { statusLabel as inviteStatusLabel, type Selection } from "../invites/invite-logic.ts";
import type { GrantPickerProject } from "../shared/GrantPicker.tsx";
import type { MemberAccessDto, MemberDto, MemberSourceDto, MemberStatus } from "./api.ts";
import { copy } from "./member-copy.ts";

const p2 = (n: number): string => String(n).padStart(2, "0");

export function memberStatusLabel(status: MemberStatus): string {
  return status === "locked" ? "Đã khoá" : status === "password_change_required" ? "Chờ đổi mật khẩu" : "Đang hoạt động";
}

export const roleLabel = (role: MemberDto["role"]): string => (role === "admin" ? "Admin" : "Thành viên");

/** "Vào qua Link mời #N · tạo dd/MM bởi X · Đang mời" hoặc "Không qua link mời". */
export function sourceLabel(source: MemberSourceDto | null): string {
  if (source === null) return copy.noSource;
  const d = new Date(source.createdAt);
  const day = Number.isNaN(d.getTime()) ? source.createdAt : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
  return `Vào qua Link mời #${source.inviteId} · tạo ${day} bởi ${source.createdBy ?? "?"} · ${inviteStatusLabel(source.status)}`;
}

export const lastLoginLabel = (iso: string | null): string => (iso === null ? copy.neverLoggedIn : `Đăng nhập lần cuối ${formatTime(iso)}`);

export const sessionsLabel = (n: number): string => (n === 0 ? copy.noSessions : `${n} phiên đang mở`);

export const lockedAtLabel = (iso: string): string => `Khoá lúc ${formatTime(iso)}`;

/** Chữ của một project đã cấp: còn theo dõi → tên (hoặc ref); đã thôi → "{ref} (đã thôi theo dõi)". */
export const projectLabel = (p: { readonly title: string | null; readonly ref: string; readonly tracked: boolean }): string =>
  p.tracked ? (p.title ?? p.ref) : `${p.ref} ${copy.goneSuffix}`;

/** Các dòng quyền: admin "Mọi quyền"; member mỗi tool một dòng "Tên tool · project, …"; không tool nào → "Chưa được cấp tool nào". */
export function accessLines(access: MemberAccessDto, toolName: (id: string) => string): string[] {
  if (access.kind === "full") return [copy.allAccess];
  if (access.tools.length === 0) return [copy.noTools];
  return access.tools.map((t) => `${toolName(t.tool)} · ${t.projects.map(projectLabel).join(", ")}`);
}

export interface RowActions {
  readonly editAccess: boolean;
  readonly lock: boolean;
  readonly unlock: boolean;
  readonly resetPassword: boolean;
  readonly editUsername: boolean;
}

/** Admin và chính mình: chỉ sửa username. Member: đủ bốn thao tác (khoá hoặc mở khoá theo trạng thái) + sửa username. */
export function rowActions(m: Pick<MemberDto, "role" | "isSelf" | "status">): RowActions {
  if (m.role === "admin" || m.isSelf) return { editAccess: false, lock: false, unlock: false, resetPassword: false, editUsername: true };
  const locked = m.status === "locked";
  return { editAccess: true, lock: !locked, unlock: locked, resetPassword: true, editUsername: true };
}

/** Id link nguồn nếu link còn đang mời (khung xác nhận khoá nhắc); không thì `null`. */
export const activeSourceInvite = (m: Pick<MemberDto, "source">): number | null => (m.source !== null && m.source.status === "active" ? m.source.inviteId : null);

/** Lựa chọn ban đầu của bộ chọn từ quyền hiện có (project đã thôi theo dõi vẫn được chọn). */
export function accessToSelection(access: MemberAccessDto): Selection {
  if (access.kind === "full") return {};
  return Object.fromEntries(access.tools.map((t) => [t.tool, t.projects.map((p) => p.id)]));
}

/**
 * Thân `PUT /api/admin/members/:id/access`: chỉ tool có project được chọn (bỏ hết project → `tools: []`).
 * Cảnh báo: tool `scope: "none"` (cấp cả tool, không project) sẽ bị bỏ khỏi thân; hiện chỉ có translator (`scope: "project"`), tool kiểu này cần xử lý riêng.
 */
export function accessBody(selection: Selection): { readonly tools: ReadonlyArray<{ readonly tool: string; readonly projects: string[] }> } {
  return {
    tools: Object.entries(selection)
      .filter(([, projects]) => projects.length > 0)
      .map(([tool, projects]) => ({ tool, projects: [...projects] })),
  };
}

/** Project cho bộ chọn: project đang theo dõi, rồi project đã cấp mà không còn theo dõi (nhãn "{ref} (đã thôi theo dõi)"). */
export function pickerProjects(tool: GrantableToolDto, access: MemberAccessDto): GrantPickerProject[] {
  const tracked = (tool.projects ?? []).map((p) => ({ id: p.id, label: p.title ?? p.ref, ref: p.ref }));
  if (access.kind === "full") return tracked;
  const known = new Set(tracked.map((p) => p.id));
  const gone = (access.tools.find((t) => t.tool === tool.tool)?.projects ?? [])
    .filter((p) => !known.has(p.id))
    .map((p) => ({ id: p.id, label: `${p.ref} ${copy.goneSuffix}`, ref: p.ref }));
  return [...tracked, ...gone];
}

/** Lỗi tại hàng (không phải lỗi riêng của một vùng). */
export function rowErrorText(status: number, code: string): string {
  if (status === 404 || code === "member_not_found") return copy.rowNotFound;
  if (code === "cannot_target_self" || code === "target_is_admin") return copy.rowRefused;
  return copy.rowFailed;
}

/** Lỗi sửa username: dòng chính + dòng phụ (nếu có). */
export function usernameErrorText(code: string, status: number): { readonly message: string; readonly hint?: string } {
  if (code === "username_taken") return { message: copy.usernameTaken, hint: copy.usernameReloaded };
  if (code === "invalid_username") return { message: USERNAME_RULE };
  return { message: rowErrorText(status, code) };
}
