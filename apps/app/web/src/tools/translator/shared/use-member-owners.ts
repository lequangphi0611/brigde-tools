import { useQuery } from "@tanstack/react-query";
import { memberOwnersQueryOptions } from "./member-owners.ts";

/** Trạng thái danh sách owner ở web (118 UI-1): `owners` chỉ có khi `ok`. */
export type MemberOwnersState =
  | { readonly state: "loading"; readonly owners: null }
  | { readonly state: "error"; readonly owners: null }
  | { readonly state: "ok"; readonly owners: readonly string[] };

/**
 * Danh sách owner member được thêm board (`GET /api/projects/member-owners`). `enabled = false` (admin: lối vào của admin không chờ
 * query) → luôn `loading`, không gọi API. Tải lại theo chủ đề `translator.projects` (PUT của admin) và khi focus.
 */
export function useMemberOwners(enabled: boolean): MemberOwnersState & { readonly retry: () => void } {
  const query = useQuery({ ...memberOwnersQueryOptions, enabled });
  const retry = (): void => void query.refetch();
  if (query.data !== undefined) return { state: "ok", owners: query.data, retry };
  if (query.isError) return { state: "error", owners: null, retry };
  return { state: "loading", owners: null, retry };
}
