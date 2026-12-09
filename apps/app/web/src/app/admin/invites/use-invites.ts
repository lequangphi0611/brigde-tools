import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchGrantableTools, fetchInvites, grantableToolsQueryKey, invitesQueryKey, postCreateInvite, postStopInvite, type InviteDto } from "./api.ts";

/** Một `queryFn` không ném lỗi dạng "không tìm thấy": 404 cũng là lỗi tải (không có route nào trả 404 hợp lệ ở đây). */
function unwrap<T>(r: { readonly kind: "ok"; readonly data: T } | { readonly kind: "not_found" } | { readonly kind: "error" }): T {
  if (r.kind !== "ok") throw new Error("load failed");
  return r.data;
}

const invitesQuery = { queryKey: invitesQueryKey, queryFn: async ({ signal }: { signal: AbortSignal }) => unwrap(await fetchInvites(signal)) } as const;

export function useInvites() {
  return useQuery({ ...invitesQuery, select: (d) => d.invites });
}

/** Chế độ mạng (032) từ cùng truy vấn danh sách; `undefined` khi chưa tải xong (chưa hiện dòng nhắc). */
export function useInviteNetwork() {
  return useQuery({ ...invitesQuery, select: (d) => d.network }).data;
}

export function useGrantableTools() {
  return useQuery({ queryKey: grantableToolsQueryKey, queryFn: async ({ signal }) => unwrap(await fetchGrantableTools(signal)) });
}

export function useCreateInvite() {
  const client = useQueryClient();
  return useMutation<InviteDto, Error, unknown>({
    mutationFn: postCreateInvite,
    onSuccess: () => client.invalidateQueries({ queryKey: invitesQueryKey }),
    onError: (e) => (e instanceof Error && "code" in e && e.code === "project_not_found" ? client.invalidateQueries({ queryKey: grantableToolsQueryKey }) : undefined),
  });
}

export function useStopInvite() {
  const client = useQueryClient();
  return useMutation<InviteDto, Error, number>({
    mutationFn: postStopInvite,
    onSuccess: () => client.invalidateQueries({ queryKey: invitesQueryKey }),
    // 409 (đã hết hiệu lực) hay lỗi khác: tải lại danh sách cho đúng trạng thái.
    onError: () => client.invalidateQueries({ queryKey: invitesQueryKey }),
  });
}
