import type { ProjectKey } from "./github-view.ts";

/** Cùng project: cùng `ownerType`, cùng `number`, `owner` bằng nhau không phân biệt hoa thường (như GitHub). */
export function sameProjectRef(a: ProjectKey, b: ProjectKey): boolean {
  return a.ownerType === b.ownerType && a.number === b.number && a.owner.toLowerCase() === b.owner.toLowerCase();
}
