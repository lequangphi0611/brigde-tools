import { useMutation, useQueryClient } from "@tanstack/react-query";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { putViewingProject, refreshViewingProjectData, type SelectResult } from "../../shared/viewing-project.ts";
import { fetchViewingProjects, viewingProjectQueryKey } from "./api.ts";

/** Project đang xem + danh sách project xem được, tự cập nhật theo nhịp chung (048). Ô sidebar và `/projects` dùng chung query này. */
export const useViewingProjects = () => usePolledQuery(viewingProjectQueryKey, (signal) => fetchViewingProjects(signal));

/**
 * Đổi project đang xem (048): `PUT`; thành công thì huỷ/xoá cache Inbox/Backlog của project cũ, làm mới query viewing-project
 * (tên trên sidebar) rồi gọi `onSwitched`. Thất bại: ở lại, làm mới ngầm danh sách để card theo server.
 */
export function useSwitchProject(onSwitched: () => void) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (seq: number) => putViewingProject(seq),
    onSuccess: async (result: SelectResult) => {
      if (result === "ok") {
        await refreshViewingProjectData(client);
        await client.invalidateQueries({ queryKey: viewingProjectQueryKey, exact: true });
        onSwitched();
      } else {
        void refreshViewingProjectData(client);
        void client.invalidateQueries({ queryKey: viewingProjectQueryKey, exact: true });
      }
    },
  });
  const result = mutation.data;
  return {
    select: (seq: number): void => mutation.mutate(seq),
    pending: mutation.isPending,
    pendingSeq: mutation.isPending ? mutation.variables : undefined,
    failure: !mutation.isPending && result !== undefined && result !== "ok" ? result : null,
  };
}
