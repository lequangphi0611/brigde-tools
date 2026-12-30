import { CLIENT_ERRORS_PATH } from "../../shared/api/session-expiry.ts";
import type { ClientError } from "./report.ts";

/**
 * Gửi một báo cáo trang hỏng (221): một lần rồi thôi, không dùng kết quả, không gửi lại, lỗi gì cũng nuốt (AC-12). Thân phản hồi vẫn
 * được hút hết (xem `usage/api.ts`).
 */
export function sendClientError(error: ClientError): void {
  void fetch(CLIENT_ERRORS_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(error) })
    .then((res) => res.arrayBuffer())
    .catch(() => {});
}
