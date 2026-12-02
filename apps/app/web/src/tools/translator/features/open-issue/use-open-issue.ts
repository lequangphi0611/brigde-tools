import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { postOpenByUrl, type OpenByUrlResult } from "./api.ts";

/** Mở issue bằng URL (011). Thành công: làm mới danh sách `/` rồi điều hướng tới trang issue. */
export function useOpenIssue() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: (url: string) => postOpenByUrl(url),
    onSuccess: async (result: OpenByUrlResult) => {
      if (result.kind !== "opened") return;
      await client.invalidateQueries({ queryKey: ["translator", "issue-list"], exact: true });
      await navigate({ to: "/issues/$id", params: { id: result.issueId } });
    },
  });
  const failure = mutation.data?.kind === "failed" ? mutation.data : null;
  return { open: (url: string) => mutation.mutate(url), reset: mutation.reset, pending: mutation.isPending, failure };
}
