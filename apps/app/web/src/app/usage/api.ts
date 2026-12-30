import type { UsageTool } from "./screen.ts";

export const USAGE_PATH = "/api/usage";

/**
 * Báo một lượt mở (220): gửi một lần rồi thôi, không dùng kết quả, không gửi lại, lỗi gì cũng nuốt (AC-12). Thân phản hồi vẫn được
 * hút hết rồi bỏ: để nguyên thì request treo ở trạng thái chưa tải xong (e2e đọc mọi phản hồi `/api/*` chờ mãi).
 */
export function sendUsage(tool: UsageTool): void {
  void fetch(USAGE_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool }) })
    .then((res) => res.arrayBuffer())
    .catch(() => {});
}
