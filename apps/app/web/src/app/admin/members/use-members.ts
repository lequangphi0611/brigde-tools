import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionQueryKey } from "../../../shared/api/viewer-role.ts";
import { fetchMembers, membersQueryKey, postLock, postResetPassword, postUnlock, putAccess, putUsername, type MemberDto } from "./api.ts";

export function useMembers() {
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
