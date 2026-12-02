import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { backlogQueryKey, backlogQueryKeyBase, fetchBacklog, postLoadIssue, type BacklogState, type LoadIssueResult } from "./api.ts";

type LoadFailure = Extract<LoadIssueResult, { kind: "failed" }>;

/** Backlog của một project + bộ lọc, tự cập nhật khi tab hiện. */
export const useBacklog = (project: number | undefined, state: BacklogState) =>
  usePolledQuery(backlogQueryKey(project, state), (signal) => fetchBacklog(project, state, signal));

/**
 * Tải nội dung một issue chỉ có mốc (023). Thành công: làm mới backlog + Inbox rồi mở trang issue.
 * Lỗi giữ theo từng dòng (UI state, không phải dữ liệu server) tới lần bấm sau của dòng đó.
 */
export function useLoadIssue() {
  const client = useQueryClient();
  const navigate = useNavigate();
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
        client.invalidateQueries({ queryKey: ["translator", "issue-list"], exact: true }),
      ]);
    },
  });
  return {
    load: (issueId: string) =>
      mutation.mutate(issueId, {
        onSuccess: (result: LoadIssueResult) => {
          if (result.kind !== "failed") void navigate({ to: "/issues/$id", params: { id: result.issueId } });
        },
      }),
    pendingId: mutation.isPending ? mutation.variables : null,
    failureOf: (issueId: string): LoadFailure | null => failures[issueId] ?? null,
  };
}
