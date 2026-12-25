import type { StatusTone } from "../../../shared/ui/StatusBadge.tsx";

/** Nhãn và câu theo `status`, `reason`, `read` của memo (mục "UI (176f)" của spec 176). 177f dùng chung. Mã lạ có câu mặc định, không hiện mã thô. */

export type MemoStatus = "running" | "done" | "partial" | "failed" | "cancelled" | "interrupted";

export const WORKSPACE_REMOVED_REASON = "workspace_removed";

/** `done` mà chưa gọi AI lần nào: khoảng ngày không có tin. */
const noMessages = (status: MemoStatus, aiCalls: number): boolean => status === "done" && aiCalls === 0;

export function memoStatusLabel(status: MemoStatus, reason: string | null, aiCalls: number): { readonly label: string; readonly tone: StatusTone } {
  if (noMessages(status, aiCalls)) return { label: "Không có tin", tone: "neutral" };
  switch (status) {
    case "running":
      return { label: "Đang tạo", tone: "translating" };
    case "done":
      return { label: "Đã xong", tone: "ok" };
    case "partial":
      return { label: "Thiếu một phần", tone: "warning" };
    case "failed":
      return { label: "Không tạo được", tone: "failed" };
    case "cancelled":
      return reason === WORKSPACE_REMOVED_REASON ? { label: "Đã dừng", tone: "neutral" } : { label: "Đã huỷ", tone: "neutral" };
    case "interrupted":
      return { label: "Bị dừng giữa chừng", tone: "warning" };
  }
}

/** Link đi kèm một câu lý do. */
export type ReasonLink = "ai_key" | null;

const REASONS: Readonly<Record<string, { readonly message: string; readonly link?: "ai_key" }>> = {
  no_channel_read: { message: "Không đọc được channel nào. Bridge Tools chưa gửi gì tới AI." },
  summary_failed: { message: "AI không tóm được phần tin nào. Thử chạy lại; vẫn lỗi thì báo admin." },
  too_large: {
    message: "Có quá nhiều ý nên chưa ghép được thành một memo gọn. Các ý đã tóm vẫn được lưu. Muốn gọn hơn thì tạo memo mới với ít channel hoặc ít ngày hơn.",
  },
  internal: { message: "Bridge Tools gặp lỗi khi tạo memo. Thử chạy lại; vẫn lỗi thì báo admin." },
  key_rejected: { message: "AI không nhận key: key sai hoặc đã bị thu hồi. Kiểm tra key ở trang Key AI; nếu dùng key chung thì báo admin.", link: "ai_key" },
  access_denied: { message: "Key AI này không được phép dùng model đang đặt. Kiểm tra ở trang Key AI; nếu dùng key chung thì báo admin.", link: "ai_key" },
  rate_limited: { message: "AI đang giới hạn số lần gọi, hoặc key đã hết hạn mức. Chờ một lúc rồi chạy lại; vẫn vậy thì báo admin." },
  timeout: { message: "AI trả lời quá lâu nên Bridge Tools đã dừng chờ. Chạy lại sau ít phút." },
  unreachable: { message: "Bridge Tools không gọi được tới AI. Chạy lại sau ít phút; vẫn lỗi thì báo admin." },
  bad_output: { message: "AI trả lời sai dạng nên không dùng được. Thử chạy lại; vẫn lỗi thì báo admin." },
  failed: { message: "AI trả về lỗi. Chạy lại sau ít phút; vẫn lỗi thì báo admin." },
  key_not_set: { message: "Trong lúc tạo memo, Bridge Tools không còn key AI để dùng.", link: "ai_key" },
  key_needs_reentry: { message: "Trong lúc tạo memo, Bridge Tools không đọc được key AI đã lưu của bạn nữa.", link: "ai_key" },
  shared_key_off: { message: "Trong lúc tạo memo, key chung của app không còn dùng được cho việc này.", link: "ai_key" },
  base_url_not_set: { message: "Trong lúc tạo memo, app không còn địa chỉ AI dùng được. Admin cần đặt lại." },
  base_url_needs_reentry: { message: "Trong lúc tạo memo, app không còn địa chỉ AI dùng được. Admin cần đặt lại." },
  gateway_not_confirmed: { message: "Trong lúc tạo memo, địa chỉ AI không còn khớp với địa chỉ admin đã xác nhận, nên Bridge Tools ngừng gửi tin. Admin cần xác nhận lại." },
  gateway_changed: { message: "Trong lúc tạo memo, địa chỉ AI không còn khớp với địa chỉ admin đã xác nhận, nên Bridge Tools ngừng gửi tin. Admin cần xác nhận lại." },
};
const UNKNOWN_REASON = "Không rõ vì sao. Thử chạy lại; vẫn lỗi thì báo admin.";

export function memoReason(reason: string | null): { readonly message: string; readonly link: ReasonLink } {
  const found = reason === null ? undefined : REASONS[reason];
  return { message: found?.message ?? UNKNOWN_REASON, link: found?.link ?? null };
}

/** API không nói bốn mã này xảy ra lúc tóm hay lúc ghép nên không khẳng định bên nào. */
const EITHER_STEP: readonly string[] = ["timeout", "unreachable", "bad_output", "failed"];

/** Câu đi sau câu lý do của memo `partial`; `null` khi lỗi chỉ ở bước ghép. */
export function partialFollowUp(reason: string): string | null {
  if (reason === "too_large") return null;
  return EITHER_STEP.includes(reason) ? "Memo có thể thiếu ý hoặc chưa được ghép gọn." : "Phần tin còn lại chưa được tóm.";
}

/** `tên` là tên workspace. `connect`: có link tới trang Kết nối Slack. */
export function channelReadProblem(read: string, workspaceName: string): { readonly message: string; readonly connect: boolean } {
  switch (read) {
    case "not_connected":
      return { message: `Chưa kết nối Slack ở “${workspaceName}”.`, connect: true };
    case "needs_reentry":
      return { message: `Kết nối Slack ở “${workspaceName}” không còn dùng được, cần dán lại token.`, connect: true };
    case "workspace_not_found":
      return { message: `Workspace “${workspaceName}” không còn trong danh sách được phép.`, connect: false };
    case "slack_unreachable":
      return { message: "Bridge Tools không gọi được tới Slack.", connect: false };
    case "slack_error":
      return { message: "Slack trả về lỗi khi đọc channel này.", connect: false };
    case "slack_rate_limited":
      return { message: "Slack giới hạn số lần đọc nên Bridge Tools đã dừng đọc channel này.", connect: false };
    case "timeout":
      return { message: "Hết thời gian đọc Slack (tối đa 30 phút cho cả memo) nên channel này chưa đọc xong.", connect: false };
    case "too_many_messages":
      return { message: "Channel có quá nhiều tin trong khoảng ngày này. Chọn khoảng ngày ngắn hơn rồi tạo memo mới.", connect: false };
    default:
      return { message: "Không đọc được channel này.", connect: false };
  }
}
