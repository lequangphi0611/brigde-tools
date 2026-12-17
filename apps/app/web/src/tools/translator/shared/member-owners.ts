import type { QueryClient } from "@tanstack/react-query";
import { getJson } from "../../../shared/api/get-json.ts";

/**
 * Danh sách owner (org/user GitHub) admin cho phép member tự thêm board (118, ADR-0055): `GET /api/projects/member-owners` → `{ owners }`.
 * Route `read`, mọi người có translator gọi được (không `adminOnly`). Khoá dùng chung cho lối vào của member (Backlog, `/projects`,
 * màn chưa có board), guard `/projects/new`, wizard và trang `/admin/projects`; chủ đề `translator.projects` làm mới (PUT của admin).
 */
export const memberOwnersQueryKey = ["translator", "member-owners"] as const;

/** Thân `GET /api/projects/member-owners` → mảng owner; hình lạ → ném (query vào trạng thái lỗi). */
export function pickMemberOwners(json: unknown): readonly string[] {
  const owners = (json as { owners?: unknown } | null)?.owners;
  if (!Array.isArray(owners) || !owners.every((o) => typeof o === "string")) throw new Error("bad member-owners body");
  return owners as string[];
}

/** Query function (ném khi lỗi để `useQuery` / `fetchQuery` thấy lỗi). */
export async function fetchMemberOwners({ signal }: { readonly signal?: AbortSignal }): Promise<readonly string[]> {
  const res = await getJson(`/api/projects/member-owners`, signal, pickMemberOwners);
  if (res.kind !== "ok") throw new Error("member-owners unavailable");
  return res.data;
}

export const memberOwnersQueryOptions = { queryKey: memberOwnersQueryKey, queryFn: fetchMemberOwners } as const;

/**
 * Member có lối vào "Thêm project" (118 UI-1, AC-14): chỉ khi danh sách đã tải và có ≥ 1 owner. Chưa tải / lỗi tải (`undefined`/`null`)
 * hoặc rỗng → không (danh sách rỗng = tính năng tắt).
 */
export function canMemberAddProject(owners: readonly string[] | null | undefined): boolean {
  return owners !== null && owners !== undefined && owners.length > 0;
}

/** Owner liệt kê trong câu (118 UI): đủ cả danh sách (tối đa 50), cách nhau ", ". */
export const ownersText = (owners: readonly string[]): string => owners.join(", ");

/** Danh sách owner đọc trong guard: mảng, hoặc `"error"` khi không đọc được. */
export type OwnersRead = readonly string[] | "error";

/**
 * Quyết định guard `/projects/new` (118 UI-3, AC-14), chạy sau guard tool: admin → vào (như 013b); member: danh sách rỗng →
 * trang chỉ admin (như 031); ≥ 1 owner → vào; lỗi đọc → vào (server vẫn chặn bằng `owner_not_allowed`).
 */
export function newProjectAccess(admin: boolean, owners: OwnersRead): "enter" | "admin_only" {
  if (admin) return "enter";
  if (owners === "error") return "enter";
  return owners.length > 0 ? "enter" : "admin_only";
}

/** Đọc danh sách owner cho guard (luôn hỏi lại server); lỗi bất kỳ → `"error"`. */
export async function readMemberOwners(queryClient: QueryClient): Promise<OwnersRead> {
  try {
    return await queryClient.fetchQuery({ ...memberOwnersQueryOptions, staleTime: 0 });
  } catch {
    return "error";
  }
}
