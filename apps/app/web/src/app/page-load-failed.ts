/** Trang "Không tải được trang" (199): chữ chốt của AC-4, AC-6 và quyết định khi bấm "Tải lại". */
export const PAGE_LOAD_FAILED_COPY = {
  title: "Không tải được trang",
  body: "Có thể Bridge Tools vừa có bản mới, đang tắt hoặc mất mạng.",
  reload: "Tải lại",
  checking: "Đang kiểm tra…",
  noReply: "Bridge Tools chưa trả lời. Hãy thử lại sau ít phút.",
} as const;

/** Chỉ tải lại khi server trả lời (D-5): tải lại lúc app còn tắt là rơi vào trang lỗi của trình duyệt. `false` = chưa trả lời. */
export async function reloadWhenServerAnswers(askServer: () => Promise<unknown>, reload: () => void): Promise<boolean> {
  try {
    await askServer();
  } catch {
    return false;
  }
  reload();
  return true;
}
