import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Loaded } from "../../../../shared/api/polled.ts";
import { issuePageQueryKey, postTranslateNow, type IssuePageDto } from "./api.ts";
import type { TranslateNowDone } from "./translate-now.ts";

/**
 * Gửi yêu cầu Dịch ngay (011). Xong thì `invalidateQueries` trang issue (không tự sửa cache) rồi ghi nhận `done`
 * kèm số nội dung cần dịch sau khi tải lại. `count` là giá trị hiện tại của trang (0 khi chưa có dữ liệu).
 */
export function useTranslateNow(issueId: string, count: number) {
  const client = useQueryClient();
  const latest = useRef(count);
  latest.current = count;
  const [done, setDone] = useState<TranslateNowDone | null>(null);
  const mutation = useMutation({
    mutationFn: () => postTranslateNow(issueId),
    onSuccess: () => client.invalidateQueries({ queryKey: issuePageQueryKey(issueId), exact: true }),
  });
  const send = (): void => {
    setDone(null);
    mutation.mutate(undefined, {
      onSuccess: ({ queued }) => {
        // Đọc số liệu mới ngay từ cache (React có thể chưa kịp render dữ liệu vừa tải lại).
        const fresh = client.getQueryData<Loaded<IssuePageDto>>(issuePageQueryKey(issueId));
        setDone({ queued, baselineCount: fresh?.kind === "ok" ? fresh.data.translateNow.count : latest.current });
      },
    });
  };
  return { send, pending: mutation.isPending, failed: mutation.isError, done };
}
