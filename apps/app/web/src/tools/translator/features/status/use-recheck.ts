import { useMutation, useQueryClient } from "@tanstack/react-query";
import { postRecheck, statusQueryKey, statusSummaryQueryKey } from "./api.ts";

/** Nút "Kiểm lại": POST rồi `invalidateQueries` trang và summary (huy hiệu), không tự sửa cache. */
export function useRecheck() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: postRecheck,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: statusQueryKey, exact: true }),
        client.invalidateQueries({ queryKey: statusSummaryQueryKey, exact: true }),
      ]);
    },
  });
  return { send: (): void => mutation.mutate(), pending: mutation.isPending, failed: mutation.isError };
}
