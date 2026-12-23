import type { BacklogState } from "./api.ts";

/**
 * Bộ lọc Backlog trên URL (023, 010, 134): trạng thái, từ khoá, Status (nhiều), chưa assign ai, "Việc có thể nhận". Hàm thuần; mặc định
 * không ghi lên URL. Project không nằm trên URL (048).
 */
export interface BacklogFilter {
  readonly state: BacklogState;
  readonly q: string;
  readonly statuses: readonly string[];
  readonly unassigned: boolean;
  readonly claimable: boolean;
}

/** Search của `/backlog` (không gồm `issue`): bỏ giá trị mặc định. */
export interface BacklogUrlSearch {
  readonly state?: BacklogState;
  readonly q?: string;
  readonly status?: string[];
  readonly assignee?: "none";
  readonly view?: "claimable";
}

export function backlogUrlSearch(f: BacklogFilter): BacklogUrlSearch {
  return {
    ...(f.state !== "open" ? { state: f.state } : {}),
    ...(f.q !== "" ? { q: f.q } : {}),
    ...(f.statuses.length > 0 ? { status: [...f.statuses] } : {}),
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
export const hasExtraFilter = (f: Pick<BacklogFilter, "statuses" | "unassigned" | "claimable">): boolean => f.statuses.length > 0 || f.unassigned || f.claimable;

/** Ô người được assign trên dòng: `null` = không biết (không hiện phần tử). */
export function assigneesLabel(assignees: readonly string[] | null): string | null {
  if (assignees === null) return null;
  return assignees.length === 0 ? "Chưa ai nhận" : assignees.map((a) => `@${a}`).join(", ");
}

/** `data-assigned` của dòng. */
export const assignedAttr = (assignees: readonly string[] | null): "true" | "false" | "unknown" => (assignees === null ? "unknown" : assignees.length > 0 ? "true" : "false");
