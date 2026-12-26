/** Trang "Không tải được trang" (199): chữ chốt của AC-4, AC-6 và quyết định khi bấm "Tải lại". */
export const PAGE_LOAD_FAILED_COPY = {
  title: "Không tải được trang",
  body: "Có thể Bridge Tools vừa có bản mới, đang tắt hoặc mất mạng.",
  reload: "Tải lại",
  checking: "Đang kiểm tra…",
  noReply: "Bridge Tools chưa trả lời. Hãy thử lại sau ít phút.",
} as const;

/**
 * Chỉ tải lại khi server trả lời (D-5): tải lại lúc app còn tắt là rơi vào trang lỗi của trình duyệt. `left`: người dùng đã sang trang
 * khác trong lúc chờ, không được tải lại trang họ đang dùng.
 */
export async function reloadWhenServerAnswers(
  askServer: (signal: AbortSignal) => Promise<unknown>,
  reload: () => void,
  signal: AbortSignal,
): Promise<"reloading" | "no-reply" | "left"> {
  try {
    await askServer(signal);
  } catch {
    return signal.aborted ? "left" : "no-reply";
  }
  if (signal.aborted) return "left";
  reload();
  return "reloading";
}
