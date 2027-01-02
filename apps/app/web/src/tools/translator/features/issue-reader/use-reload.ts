import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { postReload } from "./api.ts";

/**
 * "Tải lại" issue đã dọn (230). Làm mới trang issue, quan hệ, Inbox và Backlog rồi mới coi là xong. Khoá bấm hai lần bằng cờ đồng bộ
 * vì nút chỉ `aria-disabled` để không mất focus. Không lưu kết quả: mở lại trang thì về câu "đã được dọn".
 */
export function useReload(issueId: string) {
  const client = useQueryClient();
  const inFlight = useRef(false);
  const mutation = useMutation({
    // Mất mạng thì báo lỗi ngay, không để TanStack treo rồi tự gửi lại.
    networkMode: "always",
    mutationFn: async () => {
      const result = await postReload(issueId);
      if (result === "ok") {
        await Promise.all(["issue-page", "issue-sub-issues", "issue-list", "backlog"].map((key) => client.invalidateQueries({ queryKey: ["translator", key] })));
      }
      return result;
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const send = (): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    mutation.mutate();
  };
  return { send, pending: mutation.isPending, failed: mutation.isError, unavailable: mutation.data === "unavailable", done: mutation.data === "ok" };
}
