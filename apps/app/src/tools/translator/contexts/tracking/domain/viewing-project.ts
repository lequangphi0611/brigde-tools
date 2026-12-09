import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { inScope } from "../../../../../shared/project-scope.ts";
import type { TrackedProject } from "./issue.ts";

/**
 * Project đang xem hiệu lực (048, D-2): lựa chọn đã lưu nếu nằm trong project xem được; không thì project xem được có
 * `seq` nhỏ nhất; không có project xem được nào thì `null`. Không phụ thuộc thứ tự mảng đầu vào.
 */
export function resolveViewingProject<P extends Pick<TrackedProject, "id" | "seq">>(selected: string | null, viewable: readonly P[]): P | null {
  if (selected !== null) {
    const chosen = viewable.find((p) => p.id === selected);
    if (chosen) return chosen;
  }
  let min: P | null = null;
  for (const p of viewable) if (min === null || p.seq < min.seq) min = p;
  return min;
}

/** Project xem được (031, D-1): project đang theo dõi ∩ phạm vi project của người xem; giữ thứ tự đầu vào. */
export function viewableProjects<P extends Pick<TrackedProject, "id">>(active: readonly P[], scope: ProjectScope): P[] {
  return active.filter((p) => inScope(scope, p.id));
}
