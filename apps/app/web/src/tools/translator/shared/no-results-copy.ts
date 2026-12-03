export type ListState = "open" | "closed" | "all";

export interface NoResultsCopy {
  readonly title: string;
  readonly detail: string;
  /** Có nút "Xem Tất cả" (đặt `state=all`, giữ từ khoá + project). */
  readonly showAll: boolean;
}

/**
 * Copy khi tìm không ra dòng nào (Inbox `inbox-no-results` và Backlog `backlog-no-results`, spec 010).
 * `counts` tính sau tìm, trước lọc trạng thái: nếu trạng thái kia có kết quả thì gợi ý xem Tất cả.
 */
export function searchNoResultsCopy(q: string, state: ListState, counts: { readonly open: number; readonly closed: number }): NoResultsCopy {
  const title = `Không có issue khớp “${q}”.`;
  if (state === "open" && counts.closed > 0) return { title, detail: `Có ${counts.closed} issue đã đóng khớp từ khoá.`, showAll: true };
  if (state === "closed" && counts.open > 0) return { title, detail: `Có ${counts.open} issue đang mở khớp từ khoá.`, showAll: true };
  return { title, detail: "Tìm theo số issue (#123) hoặc chữ trong tiêu đề tiếng Nhật / tiếng Việt, gõ đúng dấu.", showAll: false };
}

/** Copy khi không có từ khoá mà lọc trạng thái làm danh sách rỗng (Inbox, `data-reason="state"`). */
export function stateNoResultsCopy(state: "open" | "closed"): NoResultsCopy {
  return state === "open"
    ? { title: "Không có issue đang mở.", detail: "Issue đã đóng vẫn xem được ở “Đóng” hoặc “Tất cả”.", showAll: true }
    : { title: "Không có issue đã đóng.", detail: "Issue đang mở xem ở “Mở” hoặc “Tất cả”.", showAll: true };
}
