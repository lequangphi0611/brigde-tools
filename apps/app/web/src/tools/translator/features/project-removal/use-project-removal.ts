import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { deleteProject, fetchRemovalPreview, removalPreviewQueryKey } from "./api.ts";
import type { ProjectRemoved, RemovalPreview, RemoveErrorCode, RemoveResult } from "./project-removal-logic.ts";

let opens = 0;

/**
 * Một lần mở hộp gỡ board (120a UI-3): đọc mới xem trước khi mở và khi "Thử lại" (query tắt, khoá riêng mỗi lần mở, `gcTime: 0`);
 * gửi `DELETE` (lỗi giữ tới lần bấm sau). Gỡ xong gọi `onRemoved` của nơi mở (danh sách admin, Backlog member) trước, đợi nếu nó trả
 * promise (member điều hướng về `/`), rồi mới làm mới mọi query của translator (Inbox, Backlog, project đang xem…): tránh Backlog của
 * board vừa gỡ tải lại và nháy "không tìm thấy project" trước khi rời trang.
 */
export function useProjectRemoval(seq: number, onRemoved: (removed: ProjectRemoved) => void | Promise<unknown>) {
  const client = useQueryClient();
  const [openId] = useState(() => String(++opens));
  const [removeError, setRemoveError] = useState<RemoveErrorCode | null>(null);
  const query = useQuery<RemovalPreview>({
    queryKey: removalPreviewQueryKey(seq, openId),
    queryFn: ({ signal }) => fetchRemovalPreview(seq, signal),
    enabled: false,
    gcTime: 0,
  });
  const { refetch } = query;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  const mutation = useMutation<RemoveResult>({ mutationFn: () => deleteProject(seq) });
  const preview: RemovalPreview | null = query.isFetching ? null : (query.data ?? null);
  return {
    preview,
    removeError,
    removing: mutation.isPending,
    retry: (): void => void refetch(),
    remove: (): void => {
      if (mutation.isPending) return;
      setRemoveError(null);
      mutation.mutate(undefined, {
        onSuccess: (result) => {
          if (result.kind === "failed") {
            setRemoveError(result.code);
            return;
          }
          void Promise.resolve(onRemoved(result.removed))
            .catch(() => undefined)
            .then(() => client.invalidateQueries({ queryKey: ["translator"] }));
        },
        onError: () => setRemoveError("unknown"),
      });
    },
  };
}
