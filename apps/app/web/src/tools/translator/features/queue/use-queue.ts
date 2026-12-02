import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchQueue, postCancelTranslation, postPauseQueue, postResumeQueue, postRetryJob, queueQueryKey } from "./api.ts";
import { pausedBadge } from "./queue-labels.ts";

/** Dữ liệu trang hàng đợi, tự cập nhật khi tab hiện. */
export const useQueue = () => usePolledQuery(queueQueryKey, fetchQueue);

/** Dấu tạm dừng cạnh mục "Hàng đợi". Lỗi tải → không dấu. */
export function useQueuePausedBadge(): NavBadge | null {
  const { value } = usePolledQuery(queueQueryKey, fetchQueue);
  return pausedBadge(value.state === "ok" ? value.data.paused : null);
}

/** Lệnh ghi của trang hàng đợi. Xong thì `invalidateQueries` hàng đợi (và trang issue khi đổi theo dõi), không tự sửa cache. */
export function useQueueActions() {
  const client = useQueryClient();
  const refresh = (): Promise<unknown> => Promise.all([client.invalidateQueries({ queryKey: queueQueryKey, exact: true }), client.invalidateQueries({ queryKey: ["translator", "issue-page"] })]);
  const cancel = useMutation({ mutationFn: (issueId: string) => postCancelTranslation(issueId), onSuccess: refresh });
  const retry = useMutation({ mutationFn: (jobId: number) => postRetryJob(jobId), onSuccess: refresh });
  const pause = useMutation({ mutationFn: postPauseQueue, onSuccess: refresh });
  const resume = useMutation({ mutationFn: postResumeQueue, onSuccess: refresh });
  return { cancel, retry, pause, resume };
}
