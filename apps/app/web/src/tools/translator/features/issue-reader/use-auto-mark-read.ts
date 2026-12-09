import { useEffect, useState } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { useMarkIssueRead } from "../unread/index.ts";
import type { ReadStateDto } from "./api.ts";
import { shouldAutoMarkRead } from "./auto-mark-read.ts";

function useTabVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const onChange = (): void => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

/**
 * Mở trang issue (hoặc bản dịch mới tới khi đang xem) là đã đọc: gửi `read` với `upTo` = `lastTranslatedAt` đang hiển thị.
 * `suppressed` = người dùng vừa bấm "Đánh dấu chưa đọc" trong lượt xem này. Lỗi gửi bị nuốt (không báo, không làm hỏng trang);
 * không gửi lại cho tới khi mốc đổi.
 */
export function useAutoMarkRead(issueId: string, read: ReadStateDto | null, contentsLoaded: boolean, suppressed: boolean): void {
  const visible = useTabVisible();
  const isAdmin = useIsAdmin();
  const { mutate } = useMarkIssueRead();
  const unread = read?.unread ?? false;
  const upTo = read?.lastTranslatedAt ?? null;
  useEffect(() => {
    if (!shouldAutoMarkRead({ contentsLoaded, unread, suppressed, visible, isAdmin })) return;
    mutate({ issueId, upTo }, { onError: () => undefined });
  }, [issueId, contentsLoaded, unread, upTo, suppressed, visible, isAdmin, mutate]);
}
