import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Loaded } from "../../../../shared/api/polled.ts";
import { issuePageQueryKey, postTranslateNow, type IssuePageDto } from "./api.ts";
import type { AiUnavailableReason, TranslateNowDone } from "./translate-now.ts";

/**
 * Gửi yêu cầu Dịch ngay (011). Xong thì `invalidateQueries` trang issue (không tự sửa cache) rồi ghi nhận `done`
 * kèm số nội dung cần dịch sau khi tải lại. `count` là giá trị hiện tại của trang (0 khi chưa có dữ liệu).
 * (116, UI-1) `409 ai_unavailable` không phải lỗi gửi: `aiReason` mang lý do (Notice `translate-now-ai-notice`; server không ghi gì nên
 * không tải lại trang), `failed` chỉ cho lỗi mạng / 5xx / phản hồi hỏng. Bấm lần kế xoá cả hai.
 */
export function useTranslateNow(issueId: string, count: number) {
  const client = useQueryClient();
  const latest = useRef(count);
  latest.current = count;
  const [done, setDone] = useState<TranslateNowDone | null>(null);
  const [aiReason, setAiReason] = useState<AiUnavailableReason | null>(null);
  const mutation = useMutation({
    mutationFn: () => postTranslateNow(issueId),
    onSuccess: (result) => (result.kind === "queued" ? client.invalidateQueries({ queryKey: issuePageQueryKey(issueId), exact: true }) : undefined),
  });
  const send = (): void => {
    setDone(null);
    setAiReason(null);
    mutation.mutate(undefined, {
      onSuccess: (result) => {
        if (result.kind === "ai_unavailable") {
          setAiReason(result.reason);
          return;
        }
        // Đọc số liệu mới ngay từ cache (React có thể chưa kịp render dữ liệu vừa tải lại).
        const fresh = client.getQueryData<Loaded<IssuePageDto>>(issuePageQueryKey(issueId));
        setDone({ queued: result.queued, baselineCount: fresh?.kind === "ok" ? fresh.data.translateNow.count : latest.current });
      },
    });
  };
  return { send, pending: mutation.isPending, failed: mutation.isError, aiReason, done };
}
