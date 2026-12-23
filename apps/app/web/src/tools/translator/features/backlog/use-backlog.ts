import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { issuePanelNav } from "../issue-reader/index.ts";
import { backlogQueryKey, backlogQueryKeyBase, fetchBacklog, postLoadIssue, putClaimableStatuses, putSavedFilter, type BacklogRequest, type LoadIssueResult, type SavedFilterDto } from "./api.ts";

type LoadFailure = Extract<LoadIssueResult, { kind: "failed" }>;

/** Backlog của một project + bộ lọc + từ khoá, tự cập nhật khi tab hiện. Giữ dữ liệu cũ khi đổi bộ lọc để ô tìm không bị dựng lại. */
export const useBacklog = (project: number | undefined, filter: BacklogRequest) =>
  usePolledQuery(backlogQueryKey(project, filter), (signal) => fetchBacklog(project, filter, signal), { keepPrevious: true });

/** Lưu tập Status "có thể nhận" (134); thành công thì làm mới Backlog. */
export function useSaveClaimableStatuses() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ project, statuses }: { readonly project: number; readonly statuses: readonly string[] }) => {
      const result = await putClaimableStatuses(project, statuses);
      if (!result.ok) throw new Error("save_failed");
      return result.statuses;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: backlogQueryKeyBase });
    },
  });
}

/** Lưu (`filter`) hoặc bỏ (`null`) bộ lọc đã lưu của board (135); thành công thì làm mới Backlog (bộ lọc đang xem không đổi). */
export function useSaveBacklogFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ project, filter }: { readonly project: number; readonly filter: SavedFilterDto | null }) => {
      const result = await putSavedFilter(project, filter);
      if (!result.ok) throw new Error("save_failed");
      return result.filter;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: backlogQueryKeyBase });
    },
  });
}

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
