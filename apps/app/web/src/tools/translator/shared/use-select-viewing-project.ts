import { useMutation, useQueryClient } from "@tanstack/react-query";
import { putViewingProject, refreshViewingProjectData, type SelectResult } from "./viewing-project.ts";

/** Copy tạm của spec 048 AC-13; lỗi khác `project_not_found` dùng dòng thứ hai. */
export const selectErrorCopy = (result: Exclude<SelectResult, "ok">): string =>
  result === "not_found" ? "Không đổi được project: project không còn được theo dõi." : "Không đổi được project: app không phản hồi.";

/**
 * Đổi project đang xem (048). Thành công: huỷ lần làm mới đang bay rồi tải lại Inbox/Backlog, `pending` giữ tới khi tải xong.
 * Thất bại: báo lỗi ngay và tải lại ngầm (không chờ) để bộ chọn cập nhật theo server.
 */
export function useSelectViewingProject() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (seq: number) => putViewingProject(seq),
    onSuccess: async (result) => {
      if (result === "ok") await refreshViewingProjectData(client);
      else void refreshViewingProjectData(client);
    },
  });
  const result = mutation.data;
  return {
    select: (seq: number): void => mutation.mutate(seq),
    /** Xoá lỗi của lần đổi trước (gọi khi mở lại bảng). */
    resetError: (): void => mutation.reset(),
    pending: mutation.isPending,
    pendingSeq: mutation.isPending ? mutation.variables : undefined,
    error: !mutation.isPending && result !== undefined && result !== "ok" ? selectErrorCopy(result) : null,
  };
}

export type ViewingProjectSelection = ReturnType<typeof useSelectViewingProject>;
