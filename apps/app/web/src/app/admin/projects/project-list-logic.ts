import type { NavBadge } from "../../../shared/router/tool-definition.ts";
import { formatDateTime, formatTime } from "../../../shared/lib/format-time.ts";
import type { BoardScanDto } from "../../../tools/translator/shared/board-scan.ts";
import { listCopy } from "./project-list-copy.ts";

/** Mục hoạt động của một board (120a D-7: `added`; 119: `self_granted` = một lượt tự cấp quyền xem). */
export interface ProjectActivityDto {
  readonly kind: string;
  readonly userId: number;
  readonly username: string | null;
  readonly at: string;
  readonly isNew: boolean;
}

/** Một board trên màn project (khớp `ProjectManageRow` phía server; web không import server). */
export interface ProjectManageRowDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  readonly source: "config" | "app";
  readonly memberCount: number;
  /** (119) Board hạn chế: member không tự cấp được. */
  readonly restricted: boolean;
  /** (018) Trạng thái quét; `pausedBy` là tên admin đã tạm dừng, `null` khi đang quét hoặc tài khoản không còn. */
  readonly scan?: BoardScanDto & { readonly pausedBy: string | null };
  readonly activity: readonly ProjectActivityDto[];
}

/** `GET /api/projects/manage` (120a D-7, chỉ admin). */
export interface ProjectManageDto {
  readonly asOf: string;
  readonly seenUpTo: string | null;
  readonly newCount: number;
  readonly projects: readonly ProjectManageRowDto[];
}

/** Khoá query dùng chung của trang `/admin/projects` và huy hiệu mục nav "Project"; chủ đề `translator.projects` làm mới (topics.ts). */
export const projectManageQueryKey = ["admin", "projects", "manage"] as const;

/** Thân `GET /api/projects/manage` → DTO; hình lạ → ném (query vào trạng thái lỗi). */
export function pickProjectManage(json: unknown): ProjectManageDto {
  const j = json as Partial<ProjectManageDto> | null;
  if (j === null || typeof j !== "object" || typeof j.asOf !== "string" || typeof j.newCount !== "number" || !Array.isArray(j.projects)) {
    throw new Error("bad projects/manage body");
  }
  return j as ProjectManageDto;
}

/**
 * Huy hiệu mục "Project" (UI-5, AC-16): chưa tải / lỗi (`undefined`) hoặc không có mục mới → `null`; có → số, tông `info`. Testid không
 * bắt đầu bằng `nav-admin-` (e2e 068 AC-1 so đúng mảng testid có tiền tố đó trong nhóm Quản trị).
 */
export function projectsNewBadge(data: ProjectManageDto | undefined): NavBadge | null {
  if (data === undefined || data.newCount <= 0) return null;
  return { count: data.newCount, tone: "info", testId: "admin-projects-new-badge", description: badgeDescription(data) };
}

/** (119 UI-6) Câu trình đọc màn hình theo số mục mới từng loại: chỉ board mới (hoặc loại lạ) giữ đúng câu 120a. */
function badgeDescription(data: ProjectManageDto): string {
  let added = 0;
  let selfGranted = 0;
  for (const p of data.projects) {
    for (const a of p.activity) {
      if (!a.isNew) continue;
      if (a.kind === "added") added += 1;
      else if (a.kind === "self_granted") selfGranted += 1;
    }
  }
  if (selfGranted === 0) return listCopy.badgeDescription(added > 0 ? added : data.newCount);
  if (added === 0) return listCopy.badgeSelfGrants(selfGranted);
  return `${listCopy.badgeDescription(added)}, ${listCopy.badgeSelfGrants(selfGranted)}`;
}

/**
 * Mốc đã xem cần gửi (`PUT /api/projects/manage/seen`, UI-4): chỉ khi có mục mới và `asOf` này chưa gửi trong lần xem (`lastSent`).
 * `newCount = 0` → không gửi (tránh vòng PUT → tín hiệu → tải lại → PUT); tải lại trang hay board chính admin thêm không gửi thêm.
 */
export function nextSeenUpTo(data: ProjectManageDto | undefined, lastSent: string | null): string | null {
  if (data === undefined || data.newCount <= 0) return null;
  return data.asOf === lastSent ? null : data.asOf;
}

const newSeqsOf = (data: ProjectManageDto): number[] => data.projects.filter((p) => p.activity.some((a) => a.isNew)).map((p) => p.seq);

/**
 * Tập `seq` đã thấy "mới" trong lần xem này (UI-4): cộng dồn qua các lần tải, để chip "Mới" giữ tới khi rời trang dù mốc đã lưu.
 * Không có gì thêm → trả đúng `prev` (không render lại).
 */
export function markNewSeqs(prev: ReadonlySet<number>, data: ProjectManageDto | undefined): ReadonlySet<number> {
  if (data === undefined) return prev;
  const add = newSeqsOf(data).filter((s) => !prev.has(s));
  return add.length === 0 ? prev : new Set([...prev, ...add]);
}

/**
 * Phần tử trong ô Thao tác của hàng: board `app` có nút "Quy tắc đóng" (120b UI-1) và nút "Gỡ board" (120a); board `config` chỉ có ghi
 * chú "Gỡ trong config.json" (sửa quy tắc và gỡ đều trong file).
 */
export const rowActions = (row: Pick<ProjectManageRowDto, "source">): { readonly closeRule: boolean; readonly remove: boolean; readonly configNote: boolean } => ({
  closeRule: row.source === "app",
  remove: row.source === "app",
  configNote: row.source === "config",
});

/** Hàng có chip "Mới": đã thấy mới trong lần xem này, hoặc bất kỳ mục nào (cả lượt tự cấp, 119) mới ở lần tải hiện tại. */
export const rowIsNew = (row: ProjectManageRowDto, seen: ReadonlySet<number>): boolean => seen.has(row.seq) || row.activity.some((a) => a.isNew);

export type ProjectListState = "loading" | "error" | "empty" | "ok";

/** `data-state` của khối (UI-2): có dữ liệu thì hiện (lỗi làm mới nền giữ bảng); chưa có thì đang tải hoặc lỗi. */
export function projectListState(data: ProjectManageDto | undefined, isError: boolean): ProjectListState {
  if (data !== undefined) return data.projects.length === 0 ? "empty" : "ok";
  return isError ? "error" : "loading";
}

/** Tên board: title, rỗng thì `owner/number` (như Backlog). */
export const projectName = (p: { readonly title: string | null; readonly owner: string; readonly number: number }): string =>
  p.title !== null && p.title.trim() !== "" ? p.title : `${p.owner}/${p.number}`;

/** Dòng phụ của ô Board: "{owner}/{number} · Cấu hình" hoặc "· Thêm trong app" (GATE 2 điểm 6). */
export const sourceLine = (p: Pick<ProjectManageRowDto, "owner" | "number" | "source">): string =>
  `${p.owner}/${p.number} · ${p.source === "config" ? listCopy.sourceConfig : listCopy.sourceApp}`;

/** Ô "Thêm bởi": không ghi người thêm (board `config`, hàng cũ) hoặc tên + thời điểm (giờ người xem). */
export type AddedByView =
  | { readonly kind: "none" }
  | { readonly kind: "added"; readonly name: string; readonly at: string; readonly short: string; readonly full: string };

export function addedByView(row: Pick<ProjectManageRowDto, "activity">, now: Date): AddedByView {
  const added = row.activity.find((a) => a.kind === "added");
  if (added === undefined) return { kind: "none" };
  return {
    kind: "added",
    name: added.username ?? listCopy.accountGone,
    at: added.at,
    short: formatTime(added.at, now),
    full: formatDateTime(added.at),
  };
}

/** Một lượt tự cấp trong ô Board (119 UI-4). */
export interface SelfGrantItemView {
  readonly key: string;
  readonly name: string;
  readonly at: string;
  readonly short: string;
  readonly full: string;
}

export interface SelfGrantsView {
  /** 3 lượt mới nhất (mới nhất trước). */
  readonly shown: readonly SelfGrantItemView[];
  /** Các lượt còn lại (mới nhất trước), trong `details` "Và {n} lượt khác"; rỗng thì không có `details`. */
  readonly more: readonly SelfGrantItemView[];
  readonly moreLabel: string;
}

const SELF_GRANTS_SHOWN = 3;

/** Lượt tự cấp của hàng (119 UI-4): không có lượt nào → null (không render khối `admin-project-self-grants`). */
export function selfGrantsView(row: Pick<ProjectManageRowDto, "activity">, now: Date): SelfGrantsView | null {
  const items = row.activity
    .filter((a) => a.kind === "self_granted")
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (x.a.at === y.a.at ? y.i - x.i : x.a.at < y.a.at ? 1 : -1))
    .map(({ a, i }) => ({ key: `${a.userId}-${a.at}-${i}`, name: a.username ?? listCopy.accountGone, at: a.at, short: formatTime(a.at, now), full: formatDateTime(a.at) }));
  if (items.length === 0) return null;
  const more = items.slice(SELF_GRANTS_SHOWN);
  return { shown: items.slice(0, SELF_GRANTS_SHOWN), more, moreLabel: listCopy.selfGrantsMore(more.length) };
}

/** Công tắc Hạn chế (119 UI-5): `pending` = giá trị đang gửi (null = không gửi). Đang gửi thì hiện giá trị mới (lạc quan). */
export function restrictedView(saved: boolean, pending: boolean | null): { readonly checked: boolean; readonly busy: boolean; readonly status: string } {
  if (pending !== null) return { checked: pending, busy: true, status: listCopy.restrictedSaving };
  return { checked: saved, busy: false, status: saved ? listCopy.restrictedOn : listCopy.restrictedOff };
}

export type RestrictedErrorCode = "project_not_found" | "unknown";

/** Lỗi lưu cờ hạn chế (119 UI-5): `project_not_found` làm mới danh sách (hàng biến mất cùng câu). */
export function restrictedErrorView(code: RestrictedErrorCode): { readonly code: RestrictedErrorCode; readonly text: string; readonly refresh: boolean } {
  return code === "project_not_found"
    ? { code, text: listCopy.restrictedNotFound, refresh: true }
    : { code, text: listCopy.restrictedUnknown, refresh: false };
}
