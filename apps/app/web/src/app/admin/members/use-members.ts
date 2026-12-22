import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionQueryKey } from "../../../shared/api/viewer-role.ts";
import { fetchMembers, membersQueryKey, postBulkGrant, postLock, postResetPassword, postUnlock, putAccess, putRole, putUsername, type MemberDto } from "./api.ts";

export function useMembers() {
  const client = useQueryClient();
  // Tải lại khi quay lại cửa sổ/tab. TanStack Query 5 chỉ nghe `visibilitychange` trên `window` và bỏ `focus`, nên nghe thêm `focus` của cửa sổ
  // và `visibilitychange` ngay trên tài liệu (sự kiện không bubble lên `window` thì Query bỏ lỡ; e2e 063 AC-11 phát kiểu đó).
  // Hai đường cùng tải lại là vô hại (invalidate gộp).
  useEffect(() => {
    const reload = (): void => {
      if (document.visibilityState === "visible") void client.invalidateQueries({ queryKey: membersQueryKey });
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [client]);
  return useQuery({
    queryKey: membersQueryKey,
    queryFn: async ({ signal }): Promise<readonly MemberDto[]> => {
      const r = await fetchMembers(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/**
 * Mutation của một thao tác trên hàng. Xong (thành công hay lỗi 404/409) đều tải lại danh sách cho đúng trạng thái;
 * sửa username của chính mình còn tải lại phiên để khối người dùng ở sidebar đổi tên.
 */
function useMemberMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>, reloadSession = false) {
  const client = useQueryClient();
  return useMutation<TData, Error, TVars>({
    mutationFn: fn,
    onSettled: async (_data, error) => {
      await client.invalidateQueries({ queryKey: membersQueryKey });
      if (reloadSession && !error) await client.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}

export const useSetAccess = () => useMemberMutation(({ id, body }: { id: number; body: unknown }) => putAccess(id, body));
export const useLock = () => useMemberMutation((id: number) => postLock(id));
export const useUnlock = () => useMemberMutation((id: number) => postUnlock(id));
export const useResetPassword = () => useMemberMutation((id: number) => postResetPassword(id));
export const useChangeUsername = (isSelf: boolean) => useMemberMutation(({ id, username }: { id: number; username: string }) => putUsername(id, username), isSelf);
export const useChangeRole = () => useMemberMutation(({ id, role }: { id: number; role: "admin" | "member" }) => putRole(id, role));
/** (131) Cấp thêm quyền cho nhiều người; xong (kể cả lỗi) tải lại danh sách. */
export const useBulkGrant = () => useMemberMutation((body: unknown) => postBulkGrant(body));
