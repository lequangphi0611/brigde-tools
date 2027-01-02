import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { postLoadNew } from "./api.ts";

/**
 * "Tải nội dung mới" (018). Xong thì làm mới trang issue, quan hệ, Inbox và Backlog rồi mới ghi `loadedAt` (lúc đó nội dung mới đã
 * trên màn). Khoá bấm hai lần bằng cờ đồng bộ vì nút chỉ `aria-disabled` để không mất focus.
 */
export function useLoadNew(issueId: string) {
  const client = useQueryClient();
  const inFlight = useRef(false);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const mutation = useMutation({
    // Mất mạng thì báo lỗi ngay, không để TanStack treo rồi tự gửi lại.
    networkMode: "always",
    mutationFn: () => postLoadNew(issueId),
    onSuccess: async () => {
      await Promise.all(
        ["issue-page", "issue-sub-issues", "issue-list", "backlog"].map((key) => client.invalidateQueries({ queryKey: ["translator", key] })),
      );
      setLoadedAt(new Date().toISOString());
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const send = (): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoadedAt(null);
    mutation.mutate();
  };
  return { send, pending: mutation.isPending, failed: mutation.isError, loadedAt };
}
