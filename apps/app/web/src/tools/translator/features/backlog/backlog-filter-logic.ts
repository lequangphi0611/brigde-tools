import type { BacklogState, SavedFilterDto } from "./api.ts";

/**
 * Bộ lọc Backlog trên URL (023, 010, 134, 135): trạng thái, từ khoá, Status (nhiều), (135) label (có đủ), chưa assign ai, "Việc có thể
 * nhận". Hàm thuần; mặc định không ghi lên URL. Project không nằm trên URL (048).
 */
export interface BacklogFilter {
  readonly state: BacklogState;
  readonly q: string;
  readonly statuses: readonly string[];
  readonly labels: readonly string[];
  readonly unassigned: boolean;
  readonly claimable: boolean;
}

/** Search của `/backlog` (không gồm `issue`): bỏ giá trị mặc định. */
export interface BacklogUrlSearch {
  readonly state?: BacklogState;
  readonly q?: string;
  readonly status?: string[];
  readonly label?: string[];
  readonly assignee?: "none";
  readonly view?: "claimable";
}

export function backlogUrlSearch(f: BacklogFilter): BacklogUrlSearch {
  return {
    ...(f.state !== "open" ? { state: f.state } : {}),
    ...(f.q !== "" ? { q: f.q } : {}),
    ...(f.statuses.length > 0 ? { status: [...f.statuses] } : {}),
    ...(f.labels.length > 0 ? { label: [...f.labels] } : {}),
    ...(f.unassigned ? { assignee: "none" as const } : {}),
    ...(f.claimable ? { view: "claimable" as const } : {}),
  };
}

/** Bật/tắt một tên trong danh sách, giữ thứ tự chọn (thêm vào cuối). */
export function toggleName(list: readonly string[], name: string, on: boolean): string[] {
  const without = list.filter((s) => s !== name);
  return on ? [...without, name] : without;
}

/** Dòng ghi chú khi "Việc có thể nhận" bật (UI spec 134). */
export const claimableNote = (statuses: readonly string[]): string => `Đang mở, chưa ai nhận, Status: ${statuses.join(", ")}.`;

/** Có bộ lọc ngoài trạng thái và từ khoá (để chọn câu khi danh sách rỗng). */
export const hasExtraFilter = (f: Pick<BacklogFilter, "statuses" | "labels" | "unassigned" | "claimable">): boolean =>
  f.statuses.length > 0 || f.labels.length > 0 || f.unassigned || f.claimable;

/** 190 A5: bỏ Status, label, người nhận và "Việc có thể nhận"; giữ trạng thái và từ khoá. */
export const withoutExtraFilters = (f: BacklogFilter): BacklogFilter => ({ ...f, statuses: [], labels: [], unassigned: false, claimable: false });

/** 135: câu dưới nhóm chip label khi chọn từ 2 label (nhiều label = có đủ). */
export const LABEL_ALL_HINT = "Issue có đủ các label đã chọn.";

/** 135: phần của bộ lọc được lưu (không gồm từ khoá). */
export function savedFilterOf(f: BacklogFilter): SavedFilterDto {
  return { state: f.state, statuses: [...f.statuses], labels: [...f.labels], unassigned: f.unassigned, claimable: f.claimable };
}

/** 135: bộ lọc mặc định (Mở, không chip nào). */
export const isDefaultSavedFilter = (f: SavedFilterDto): boolean =>
  f.state === "open" && f.statuses.length === 0 && f.labels.length === 0 && !f.unassigned && !f.claimable;

const sameNames = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

/** 135: hai bộ lọc giống nhau (tên so theo thứ tự đã chọn, như bản đã lưu). */
export const sameSavedFilter = (a: SavedFilterDto, b: SavedFilterDto): boolean =>
  a.state === b.state && a.unassigned === b.unassigned && a.claimable === b.claimable && sameNames(a.statuses, b.statuses) && sameNames(a.labels, b.labels);

/** 135: bộ lọc hiện tại đúng là bộ lọc đã lưu (hiện ghi chú "Đang dùng bộ lọc đã lưu"). */
export const usingSavedFilter = (current: BacklogFilter, saved: SavedFilterDto | null): boolean => saved !== null && sameSavedFilter(savedFilterOf(current), saved);

/** 135: nút "Lưu bộ lọc" bật khi bộ lọc hiện tại khác mặc định và khác bản đã lưu (bỏ lưu dùng nút riêng). */
export function canSaveFilter(current: BacklogFilter, saved: SavedFilterDto | null): boolean {
  const f = savedFilterOf(current);
  return !isDefaultSavedFilter(f) && (saved === null || !sameSavedFilter(f, saved));
}

/** 135: khoá search của `/backlog` thuộc bộ lọc lưu được; có khoá nào thì URL đã mang bộ lọc (không áp bộ lọc đã lưu). */
export function hasFilterInSearch(search: { readonly state?: unknown; readonly status?: unknown; readonly label?: unknown; readonly assignee?: unknown; readonly view?: unknown }): boolean {
  return search.state !== undefined || search.status !== undefined || search.label !== undefined || search.assignee !== undefined || search.view !== undefined;
}

/** 135: search mang bộ lọc đã lưu (không có từ khoá; mặc định không ghi). */
export function savedFilterSearch(saved: SavedFilterDto): BacklogUrlSearch {
  return backlogUrlSearch({ ...saved, q: "" });
}

/** Ô người được assign trên dòng: `null` = không biết (không hiện phần tử). */
export function assigneesLabel(assignees: readonly string[] | null): string | null {
  if (assignees === null) return null;
  return assignees.length === 0 ? "Chưa ai nhận" : assignees.map((a) => `@${a}`).join(", ");
}

/** `data-assigned` của dòng. */
export const assignedAttr = (assignees: readonly string[] | null): "true" | "false" | "unknown" => (assignees === null ? "unknown" : assignees.length > 0 ? "true" : "false");
