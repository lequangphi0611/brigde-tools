import { formatTime } from "../../../shared/lib/format-time.ts";
import { USERNAME_RULE } from "../../identity/identity-copy.ts";
import type { GrantableToolDto } from "../invites/api.ts";
import { selectedGrants, statusLabel as inviteStatusLabel, type GrantBody, type Selection, type SelectionValue } from "../invites/invite-logic.ts";
import type { GrantPickerProject } from "../shared/GrantPicker.tsx";
import type { MemberAccessDto, MemberDto, MemberSourceDto, MemberStatus } from "./api.ts";
import { copy } from "./member-copy.ts";

const p2 = (n: number): string => String(n).padStart(2, "0");

export function memberStatusLabel(status: MemberStatus): string {
  return status === "locked" ? "Đã khoá" : status === "password_change_required" ? "Chờ đổi mật khẩu" : "Đang hoạt động";
}

export const roleLabel = (role: MemberDto["role"]): string => (role === "admin" ? "Admin" : "Thành viên");

const ddMM = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
};

/** Ô "Vào qua": dòng chính "Link mời #N · Đang mời" hoặc "Không qua link mời"; dòng meta "tạo dd/MM bởi X" (chỉ khi qua link). */
export function sourceCell(source: MemberSourceDto | null): { readonly main: string; readonly detail: string | null } {
  if (source === null) return { main: copy.noSource, detail: null };
  return { main: `Link mời #${source.inviteId} · ${inviteStatusLabel(source.status)}`, detail: `tạo ${ddMM(source.createdAt)} bởi ${source.createdBy ?? "?"}` };
}

export const lastLoginCell = (iso: string | null): string => (iso === null ? copy.neverLoggedIn : formatTime(iso));

/** Dòng meta số phiên; không có phiên thì không có dòng. */
export const sessionsCell = (n: number): string | null => (n === 0 ? null : `${n} phiên đang mở`);

export const lockedAtLabel = (iso: string): string => `Khoá lúc ${formatTime(iso)}`;

/** Chữ của một project đã cấp: còn theo dõi → tên (hoặc ref); đã thôi → "{ref} (đã thôi theo dõi)". */
export const projectLabel = (p: { readonly title: string | null; readonly ref: string; readonly tracked: boolean }): string =>
  p.tracked ? (p.title ?? p.ref) : `${p.ref} ${copy.goneSuffix}`;

/**
 * Các dòng quyền: admin "Mọi quyền"; member mỗi tool một dòng "Tên tool · project, …" (tool không có project, như tool `scope: "none"` của 088: chỉ tên tool);
 * không tool nào → "Chưa được cấp tool nào".
 */
export function accessLines(access: MemberAccessDto, toolName: (id: string) => string): string[] {
  if (access.kind === "full") return [copy.allAccess];
  if (access.tools.length === 0) return [copy.noTools];
  return access.tools.map((t) => (t.projects.length === 0 ? toolName(t.tool) : `${toolName(t.tool)} · ${t.projects.map(projectLabel).join(", ")}`));
}

export type MemberMenuItem = "edit-access" | "edit-username" | "reset-password" | "lock" | "unlock" | "self-account" | "promote" | "demote";

/**
 * Mục menu ⋯ của hàng, chia nhóm (nhóm cách nhau bằng separator). Admin và chính mình: không có quyền/khoá/đặt lại;
 * hàng của mình thêm lối tới trang Tài khoản. Nhóm "vai trò" (nâng/hạ, 062) nằm giữa nhóm "sửa" và nhóm "truy cập"; admin khác có đặt lại/khoá như member.
 */
export function memberMenu(m: Pick<MemberDto, "role" | "isSelf" | "status">): MemberMenuItem[][] {
  if (m.isSelf) return [["edit-username", "self-account"]];
  const access: MemberMenuItem[] = ["reset-password", m.status === "locked" ? "unlock" : "lock"];
  if (m.role === "admin") return [["edit-username"], ["demote"], access];
  return [["edit-access", "edit-username"], ["promote"], access];
}

/** Id link nguồn nếu link còn đang mời (khung xác nhận khoá nhắc); không thì `null`. */
export const activeSourceInvite = (m: Pick<MemberDto, "source">): number | null => (m.source !== null && m.source.status === "active" ? m.source.inviteId : null);

/**
 * Lựa chọn ban đầu của bộ chọn từ quyền hiện có (project đã thôi theo dõi vẫn được chọn).
 * Tool có `scope: "none"` trong danh mục → `true` (088); DTO quyền không mang scope nên cần danh mục.
 */
export function accessToSelection(access: MemberAccessDto, catalog: readonly GrantableToolDto[]): Selection {
  if (access.kind === "full") return {};
  const none = new Set(catalog.filter((t) => t.scope === "none").map((t) => t.tool));
  return Object.fromEntries(access.tools.map((t): [string, SelectionValue] => [t.tool, none.has(t.tool) ? true : t.projects.map((p) => p.id)]));
}

/** Thân `PUT /api/admin/members/:id/access`: tool theo project có project được chọn, tool không theo project được chọn gửi `{ tool }`; bỏ hết → `tools: []`. */
export function accessBody(selection: Selection): { readonly tools: GrantBody[] } {
  return { tools: selectedGrants(selection) };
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
  if (code === "last_admin") return copy.rowLastAdmin;
  return copy.rowFailed;
}

/** Lỗi sửa username: dòng chính + dòng phụ (nếu có). */
export function usernameErrorText(code: string, status: number): { readonly message: string; readonly hint?: string } {
  if (code === "username_taken") return { message: copy.usernameTaken, hint: copy.usernameReloaded };
  if (code === "invalid_username") return { message: USERNAME_RULE };
  return { message: rowErrorText(status, code) };
}
