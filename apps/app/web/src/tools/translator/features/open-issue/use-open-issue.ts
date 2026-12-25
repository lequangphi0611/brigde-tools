import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { issuePanelNav } from "../issue-reader/index.ts";
import { postOpenByUrl, type OpenByUrlResult } from "./api.ts";

/** Mở issue bằng URL (011; 192: dán vào ô tìm). Thành công: làm mới danh sách `/` rồi mở issue dạng panel (027). */
export function useOpenIssue() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const search: { readonly issue?: string } = useSearch({ strict: false });
  const mutation = useMutation({
    mutationFn: (url: string) => postOpenByUrl(url),
    onSuccess: async (result: OpenByUrlResult) => {
      if (result.kind !== "opened") return;
      await client.invalidateQueries({ queryKey: ["translator", "issue-list"] });
      await navigate(issuePanelNav("/", search, result.issueId, { panelOpen: search.issue !== undefined }));
    },
  });
  const failure = mutation.data?.kind === "failed" ? mutation.data : null;
  // Đang gửi thì bỏ qua (Enter ở ô tìm không bị nút `disabled` chặn).
  const open = (url: string): void => {
    if (!mutation.isPending) mutation.mutate(url);
  };
  return { open, reset: mutation.reset, pending: mutation.isPending, failure };
}

export type OpenIssue = ReturnType<typeof useOpenIssue>;
