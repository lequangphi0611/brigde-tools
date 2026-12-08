import type { Toast } from "../../../../tools/translator/shared/ports/notifier.port.ts";

// Ký tự hợp lệ trong XML 1.0; mọi thứ khác (kể cả surrogate lẻ) bị bỏ.
const INVALID_XML_CHARS = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

/** Bỏ ký tự không hợp lệ trong XML 1.0 rồi escape `& < > " '`. */
export function escapeXml(text: string): string {
  return text
    .replace(INVALID_XML_CHARS, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** XML toast (ADR-0005, ADR-0016): bấm toast mở `openUrl` bằng giao thức. Hàm thuần. */
export function buildToastXml(toast: Toast): string {
  return (
    `<toast activationType="protocol" launch="${escapeXml(toast.openUrl)}">` +
    `<visual><binding template="ToastGeneric"><text>${escapeXml(toast.title)}</text><text>${escapeXml(toast.body)}</text></binding></visual>` +
    `</toast>`
  );
}
