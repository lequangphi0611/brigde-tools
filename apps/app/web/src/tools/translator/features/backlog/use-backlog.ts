import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { issuePanelNav } from "../issue-reader/index.ts";
import { backlogQueryKey, backlogQueryKeyBase, fetchBacklog, postLoadIssue, type BacklogState, type LoadIssueResult } from "./api.ts";

type LoadFailure = Extract<LoadIssueResult, { kind: "failed" }>;

/** Backlog của một project + bộ lọc + từ khoá, tự cập nhật khi tab hiện. Giữ dữ liệu cũ khi đổi bộ lọc để ô tìm không bị dựng lại. */
export const useBacklog = (project: number | undefined, state: BacklogState, q: string) =>
  usePolledQuery(backlogQueryKey(project, state, q), (signal) => fetchBacklog(project, state, q, signal), { keepPrevious: true });

/**
 * Tải nội dung một issue chỉ có mốc (023). Thành công: làm mới backlog + Inbox rồi mở issue dạng panel (027).
 * Lỗi giữ theo từng dòng (UI state, không phải dữ liệu server) tới lần bấm sau của dòng đó.
 */
export function useLoadIssue() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const search: { readonly issue?: string } = useSearch({ strict: false });
  const [failures, setFailures] = useState<Readonly<Record<string, LoadFailure>>>({});
  const mutation = useMutation({
    mutationFn: (issueId: string) => postLoadIssue(issueId),
    onMutate: (issueId: string) => setFailures(({ [issueId]: _gone, ...rest }) => rest),
    onSuccess: async (result: LoadIssueResult, issueId: string) => {
      if (result.kind === "failed") {
        setFailures((prev) => ({ ...prev, [issueId]: result }));
        return;
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: backlogQueryKeyBase }),
        client.invalidateQueries({ queryKey: ["translator", "issue-list"] }),
      ]);
    },
  });
  return {
    load: (issueId: string) =>
      mutation.mutate(issueId, {
        onSuccess: (result: LoadIssueResult) => {
          if (result.kind !== "failed") void navigate(issuePanelNav("/backlog", search, result.issueId, { panelOpen: search.issue !== undefined }));
        },
      }),
    pendingId: mutation.isPending ? mutation.variables : null,
    failureOf: (issueId: string): LoadFailure | null => failures[issueId] ?? null,
  };
}
