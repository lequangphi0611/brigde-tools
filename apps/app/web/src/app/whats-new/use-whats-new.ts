import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { useSession } from "../identity/use-session.ts";
import { fetchWhatsNew, putWhatsNewSeen, whatsNewQueryKey } from "./api.ts";
import { initialWhatsNewModal, shownBatchIds, whatsNewModalReducer, type WhatsNewBatchDto } from "./whats-new-logic.ts";

/**
 * Một lần gắn shell có sidebar (D-1, D-2): khi phiên trong cache đã đăng nhập (và không bị buộc đổi mật khẩu) thì hỏi
 * `GET /api/whats-new` đúng một lần; lần trả lời đó quyết định mở modal với **bản chụp** hay không vẽ gì.
 * Query **tắt** (`enabled: false`, ngoại lệ có tên ở `apps/app/web/CLAUDE.md`): luồng đẩy 052 (`invalidateAll`) và focus cửa sổ không tải lại;
 * `gcTime: 0` để lần gắn sau (đăng nhập lại, đổi mật khẩu xong…) không đọc dữ liệu cũ. Reducer chỉ nhận kết quả của lần `refetch` này.
 * Đóng: modal biến mất ngay, `PUT /api/whats-new/seen` với đúng id đang hiện (nhóm ≤ 50), lỗi bị nuốt (D-4).
 */
export function useWhatsNew(): { readonly batches: readonly WhatsNewBatchDto[] | null; readonly close: () => void } {
  const session = useSession();
  const ready = session?.state === "authenticated" && !session.user.mustChangePassword;
  const [state, dispatch] = useReducer(whatsNewModalReducer, initialWhatsNewModal);
  const { refetch } = useQuery({
    queryKey: whatsNewQueryKey,
    queryFn: ({ signal }) => fetchWhatsNew(signal),
    enabled: false,
    gcTime: 0,
    retry: false,
  });

  // Ghi qua `useMutation` (luật "Ghi" của web): không invalidate gì (query đang tắt, D-2); `putWhatsNewSeen` không ném (lỗi bị nuốt, D-4).
  const { mutate: markSeen } = useMutation({ mutationFn: putWhatsNewSeen });

  const asked = useRef(false);
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    void refetch().then(
      (r) => dispatch(r.status === "success" ? { type: "loaded", batches: r.data } : { type: "failed" }),
      () => dispatch({ type: "failed" }),
    );
  }, [ready, refetch]);

  const closed = useRef(false);
  const close = useCallback((): void => {
    if (state.kind !== "open" || closed.current) return;
    closed.current = true;
    const ids = shownBatchIds(state.batches);
    dispatch({ type: "close" });
    markSeen(ids);
  }, [state, markSeen]);

  return { batches: state.kind === "open" ? state.batches : null, close };
}
