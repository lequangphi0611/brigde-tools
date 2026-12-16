import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { backlogQueryKeyBase } from "../backlog/index.ts";
import { statusQueryKey, statusSummaryQueryKey } from "../status/index.ts";
import { onboardingQueryKey } from "../../shared/onboarding-key.ts";
import { viewingProjectQueryKey } from "../../shared/viewing-project.ts";
import { postAddProject, postInspect, type AddProjectInput, type InspectOkDto, type InspectResult } from "./api.ts";

/**
 * Bước Project: `POST /api/projects/inspect`. Kết quả là dữ liệu mutation trong bộ nhớ (không phải query): tải lại trang
 * thì mất, wizard quay về bước Project. Trong lúc kiểm lại, kết quả cũ bị ẩn.
 */
export function useInspectProject() {
  const mutation = useMutation({ mutationFn: postInspect });
  return {
    run: (url: string, onOk: (data: InspectOkDto) => void): void =>
      mutation.mutate(url, {
        onSuccess: (r: InspectResult) => {
          if (r.kind === "ok") onOk(r.data);
        },
      }),
    pending: mutation.isPending,
    result: mutation.isPending ? null : (mutation.data ?? null),
    reset: mutation.reset,
  };
}

/**
 * Bước Xác nhận: `POST /api/projects`. Thành công: làm mới `backlog`, project đang xem (admin thêm `onboarding`, `status`) rồi mở
 * `/backlog?project=<seq>`: link chuyển project (048) đặt project mới thành project đang xem rồi bỏ `project` khỏi URL, nên URL cuối là `/backlog` (backlog hiện "chưa quét" tới khi chu kỳ đầu xong).
 * Member (118): không đụng khoá `onboarding`/`status` (route chỉ admin): trang member không bao giờ phát `GET /api/onboarding`, `/api/status*`.
 */
export function useAddProject() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const mutation = useMutation({
    mutationFn: (input: AddProjectInput) => postAddProject(input),
    onSuccess: async (result) => {
      if (result.kind !== "added") return;
      const adminOnly = isAdmin
        ? [
            client.invalidateQueries({ queryKey: onboardingQueryKey, exact: true }),
            client.invalidateQueries({ queryKey: statusQueryKey, exact: true }),
            client.invalidateQueries({ queryKey: statusSummaryQueryKey, exact: true }),
          ]
        : [];
      await Promise.all([
        ...adminOnly,
        client.invalidateQueries({ queryKey: backlogQueryKeyBase }),
        client.invalidateQueries({ queryKey: viewingProjectQueryKey, exact: true }),
      ]);
      void navigate({ to: "/backlog", search: { project: result.seq } });
    },
  });
  return {
    run: (input: AddProjectInput): void => mutation.mutate(input),
    pending: mutation.isPending,
    error: mutation.data?.kind === "error" ? mutation.data.error : null,
    reset: mutation.reset,
  };
}
