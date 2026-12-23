import type { GrantableToolDto } from "../invites/api.ts";
import type { BulkGrantOutcome, BulkGrantResultDto, MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";

/** Người nhận cấp thêm: member chưa khoá, theo thứ tự danh sách (user chốt: bỏ qua admin và tài khoản đang khoá). */
export const bulkCandidates = (members: readonly MemberDto[]): MemberDto[] => members.filter((m) => m.role === "member" && m.status !== "locked");

export interface BulkSelection {
  readonly tool: string | null;
  readonly projects: readonly string[];
  readonly userIds: readonly number[];
}

export const EMPTY_BULK: BulkSelection = { tool: null, projects: [], userIds: [] };

const scopeOf = (tool: string | null, catalog: readonly GrantableToolDto[]) => catalog.find((t) => t.tool === tool)?.scope ?? null;

/** Bật "Cấp thêm" khi đã chọn tool, tool theo board có ≥ 1 board, và có ≥ 1 người. */
export function canBulkGrant(s: BulkSelection, catalog: readonly GrantableToolDto[]): boolean {
  const scope = scopeOf(s.tool, catalog);
  if (scope === null || s.userIds.length === 0) return false;
  return scope === "none" || s.projects.length > 0;
}

/** Thân request; chỉ gọi khi `canBulkGrant`. Board chỉ gửi với tool theo board. */
export function bulkGrantBody(s: BulkSelection, catalog: readonly GrantableToolDto[]): { tool: string; projects?: string[]; userIds: number[] } {
  const tool = s.tool ?? "";
  return scopeOf(tool, catalog) === "project" ? { tool, projects: [...s.projects], userIds: [...s.userIds] } : { tool, userIds: [...s.userIds] };
}

/** Đổi tool thì bỏ board đã chọn (board thuộc tool cũ); giữ người đã tick. */
export const chooseTool = (s: BulkSelection, tool: string): BulkSelection => (s.tool === tool ? s : { ...s, tool, projects: [] });

export const toggleIn = <T>(list: readonly T[], value: T, on: boolean): T[] => (on ? (list.includes(value) ? [...list] : [...list, value]) : list.filter((x) => x !== value));

/** "Chọn tất cả": tick hết người nhận, hoặc bỏ hết. */
export const selectAll = (s: BulkSelection, candidates: readonly MemberDto[], on: boolean): BulkSelection => ({ ...s, userIds: on ? candidates.map((m) => m.id) : [] });

/** Người đã có đủ quyền đang chọn (nhãn "Đã có"): có tool, và với tool theo board thì có mọi board đã chọn (chưa chọn board → không nhãn). */
export function alreadyHas(m: Pick<MemberDto, "access">, s: BulkSelection, catalog: readonly GrantableToolDto[]): boolean {
  const scope = scopeOf(s.tool, catalog);
  if (scope === null || m.access.kind === "full") return false;
  const grant = m.access.tools.find((t) => t.tool === s.tool);
  if (!grant) return false;
  if (scope === "none") return true;
  if (s.projects.length === 0) return false;
  const have = new Set(grant.projects.map((p) => p.id));
  return s.projects.every((p) => have.has(p));
}

/** Câu kết quả trên trang: đã cấp, đã có sẵn, bỏ qua (admin hoặc khoá), không còn. Dòng có số 0 bị bỏ, trừ dòng đầu. */
export function bulkResultLines(toolName: string, results: readonly BulkGrantResultDto[]): string[] {
  const n = (...outcomes: BulkGrantOutcome[]): number => results.filter((r) => outcomes.includes(r.outcome)).length;
  const lines = [copy.bulkGranted(toolName, n("granted"))];
  const unchanged = n("unchanged");
  const skipped = n("skipped_admin", "skipped_locked");
  const gone = n("not_found");
  if (unchanged > 0) lines.push(copy.bulkUnchanged(unchanged));
  if (skipped > 0) lines.push(copy.bulkSkipped(skipped));
  if (gone > 0) lines.push(copy.bulkGone(gone));
  return lines;
}
