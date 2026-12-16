import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useIsAdmin } from "../../../shared/api/viewer-role.ts";
import type { NavBadge } from "../../../shared/router/tool-definition.ts";
import { fetchProjectManage, putProjectsSeen } from "./api.ts";
import { nextSeenUpTo, projectManageQueryKey, projectsNewBadge } from "./project-list-logic.ts";

/**
 * Màn project của admin (`GET /api/projects/manage`, 120a D-7): một query cho trang `/admin/projects` và huy hiệu mục nav "Project".
 * Chỉ admin (route `adminOnly`; khu Quản trị chỉ admin thấy, `useIsAdmin` chặn thêm). Tải lại theo chủ đề `translator.projects` và khi focus.
 */
export function useProjectManage() {
  const isAdmin = useIsAdmin();
  return useQuery({ queryKey: projectManageQueryKey, queryFn: fetchProjectManage, enabled: isAdmin });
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
