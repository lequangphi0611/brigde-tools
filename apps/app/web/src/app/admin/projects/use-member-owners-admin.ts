import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { memberOwnersQueryKey, memberOwnersQueryOptions } from "../../../tools/translator/shared/member-owners.ts";
import { putMemberOwners } from "./api.ts";
import type { OwnersSaveResult } from "./member-owners-logic.ts";

/**
 * Khối "Owner member được thêm board" (118 UI-7): đọc danh sách (query chung với translator, tải lại theo chủ đề `translator.projects`
 * và khi focus) và lưu (`PUT`). Lưu thành công: đặt danh sách server trả về vào cache rồi vẫn invalidate (rẻ).
 */
export function useMemberOwnersAdmin() {
  const client = useQueryClient();
  const query = useQuery(memberOwnersQueryOptions);
  const mutation = useMutation({
    mutationFn: putMemberOwners,
    onSuccess: async (result: OwnersSaveResult) => {
      if (result.kind !== "ok") return;
      client.setQueryData(memberOwnersQueryKey, result.owners);
      await client.invalidateQueries({ queryKey: memberOwnersQueryKey, exact: true });
    },
  });
  const load: "loading" | "error" | "ok" = query.data !== undefined ? "ok" : query.isError ? "error" : "loading";
  return {
    load,
    owners: query.data ?? null,
    retry: (): void => void query.refetch(),
    save: (text: string, onDone: (result: OwnersSaveResult) => void): void => mutation.mutate(text, { onSuccess: onDone }),
    saving: mutation.isPending,
  };
}
