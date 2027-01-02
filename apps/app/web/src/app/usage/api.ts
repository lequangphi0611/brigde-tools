import { USAGE_PATH } from "../../shared/api/session-expiry.ts";
import { usageBody, type Screen } from "./screen.ts";

/**
 * Báo một lượt mở (220): gửi một lần rồi thôi, không dùng kết quả, không gửi lại, lỗi gì cũng nuốt (AC-12). Thân phản hồi vẫn được
 * hút hết rồi bỏ: để nguyên thì request treo ở trạng thái chưa tải xong (e2e đọc mọi phản hồi `/api/*` chờ mãi).
 */
export function sendUsage(screen: Screen): void {
  void fetch(USAGE_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: usageBody(screen) })
    .then((res) => res.arrayBuffer())
    .catch(() => {});
}
