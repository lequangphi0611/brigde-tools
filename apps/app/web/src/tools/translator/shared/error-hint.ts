/**
 * Câu hướng dẫn khoá cấu hình cần tăng cho lỗi dịch (121). Dùng chung trang issue, Hàng đợi và `/status`.
 * Phần trong cặp backtick render thành `<code>`. Mã khác → `null`.
 */
const HINTS: Readonly<Record<string, string>> = {
  output_too_large:
    "Bản dịch dài hơn giới hạn output token của model. Tăng `translator.maxOutputTokens` trong `config.json` (mặc định 32768, tối đa 64000) rồi dịch lại issue; không cần khởi động lại app.",
  timeout:
    "Lần gọi model quá thời gian cho phép. Dịch qua API (LiteLLM): tăng `translator.timeoutSeconds` trong `config.json`. Dịch qua Claude CLI: tăng `timeoutSeconds` trong file cấu hình Claude CLI.",
};

export function errorHint(code: string | null): string | null {
  return code !== null && Object.hasOwn(HINTS, code) ? (HINTS[code] as string) : null;
}

export interface HintSegment {
  readonly text: string;
  readonly code: boolean;
}

/** Tách theo cặp backtick; số backtick lẻ → coi cả chuỗi là chữ thường. */
export function hintSegments(text: string): HintSegment[] {
  const parts = text.split("`");
  if (parts.length % 2 === 0) return [{ text, code: false }];
  return parts.flatMap((t, i): HintSegment[] => (t === "" ? [] : [{ text: t, code: i % 2 === 1 }]));
}
