import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useIsAdmin } from "../../../shared/api/viewer-role.ts";
import type { NavBadge } from "../../../shared/router/tool-definition.ts";
import { fetchProjectManage, putProjectRestricted, putProjectsSeen } from "./api.ts";
import { nextSeenUpTo, projectManageQueryKey, projectsNewBadge, restrictedErrorView, type ProjectManageDto } from "./project-list-logic.ts";

/**
 * Màn project của admin (`GET /api/projects/manage`, 120a D-7): một query cho trang `/admin/projects` và huy hiệu mục nav "Project".
 * Chỉ admin (route `adminOnly`; khu Quản trị chỉ admin thấy, `useIsAdmin` chặn thêm). Tải lại theo chủ đề `translator.projects` và khi focus.
 */
export function useProjectManage(interval?: (projects: ProjectManageDto["projects"]) => number | false) {
  const isAdmin = useIsAdmin();
  return useQuery({
    queryKey: projectManageQueryKey,
    queryFn: fetchProjectManage,
    enabled: isAdmin,
    // 018: trang Project hỏi lại khi còn board chờ quét bù. Nhịp truyền từ ngoài vì file này nằm ở phần tải đầu (huy hiệu sidebar).
    refetchInterval: interval === undefined ? false : (query) => interval(query.state.data?.projects ?? []),
  });
}

/** Hook huy hiệu của mục "Project" (`ToolNavItem.useBadge`, UI-5): mount ở sidebar trên mọi trang của admin. */
export function useProjectsNewBadge(): NavBadge | null {
  return projectsNewBadge(useProjectManage().data);
}

/**
 * Lưu mốc đã xem (UI-4), chỉ ở trang `/admin/projects`: dữ liệu có mục mới mà `asOf` chưa gửi trong lần xem này → `PUT …/seen`.
 * Thành công: tải lại danh sách (huy hiệu mất). Lỗi: im lặng (huy hiệu còn, lần mở sau gửi lại).
 */
export function useMarkProjectsSeen(data: Parameters<typeof nextSeenUpTo>[0]): void {
  const client = useQueryClient();
  const lastSent = useRef<string | null>(null);
  const { mutate } = useMutation({
    mutationFn: putProjectsSeen,
    onSuccess: () => void client.invalidateQueries({ queryKey: projectManageQueryKey, exact: true }),
  });
  useEffect(() => {
    const upTo = nextSeenUpTo(data, lastSent.current);
    if (upTo === null) return;
    lastSent.current = upTo;
    mutate(upTo);
  }, [data, mutate]);
}

/**
 * Công tắc Hạn chế của một hàng (119 UI-5): bấm là gửi ngay `PUT /api/projects/:seq/restricted`. Mỗi hàng một mutation (các hàng khác vẫn
 * bấm được); đang gửi hiện giá trị mới. Thành công: chờ danh sách tải lại rồi mới thôi "đang gửi" (công tắc không nháy về giá trị cũ).
 * Lỗi: giữ câu tới lần bấm kế tiếp ở hàng này hoặc tới khi giá trị đã lưu đổi; `project_not_found` làm mới danh sách.
 */
export function useProjectRestricted(seq: number, saved: boolean) {
  const client = useQueryClient();
  const [error, setError] = useState<ReturnType<typeof restrictedErrorView> | null>(null);
  const inFlight = useRef(false);
  const refresh = () => client.invalidateQueries({ queryKey: projectManageQueryKey, exact: true });
  const mutation = useMutation({
    mutationFn: (restricted: boolean) => putProjectRestricted(seq, restricted),
    onSuccess: async (result) => {
      if (result.kind === "ok") {
        await refresh();
        return;
      }
      const view = restrictedErrorView(result.code);
      setError(view);
      if (view.refresh) void refresh();
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });
  useEffect(() => setError(null), [saved]);
  return {
    pending: mutation.isPending ? (mutation.variables ?? null) : null,
    error,
    toggle: (restricted: boolean): void => {
      if (inFlight.current) return;
      inFlight.current = true;
      setError(null);
      mutation.mutate(restricted);
    },
  };
}
