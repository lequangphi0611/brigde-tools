/** Nhãn thay cho chữ đã che trong trích đoạn gửi AI (212). Chỉ đúng các nhãn này, và bí danh đã phát trong hồ sơ, mới được coi là nhãn. */
export const CODE_BLOCK = "[khối-code]";
export const INLINE_CODE = "[code]";
export const PRIVATE_NAME = "[tên-riêng]";
export const STRANGE_WORD = "[từ-lạ]";

const FIXED = /\[(?:khối-code|code|url|email|giá-trị|đường-dẫn|số|mã|tên|từ-lạ|tên-riêng)\]/g;

export type LabelPattern = RegExp;
export const FIXED_LABELS: LabelPattern = FIXED;

/** `aliases` có dạng `[agent-1]`. Chữ người dùng gõ giống bí danh mà chưa phát thì là chữ thường, phải che như mọi chữ khác. */
export const labelsWith = (aliases: readonly string[]): LabelPattern =>
  aliases.length === 0 ? FIXED : new RegExp(`${FIXED.source}|${aliases.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}`, "g");

/** Chạy `f` trên phần nằm ngoài các nhãn. */
export function outsideLabels(text: string, labels: LabelPattern, f: (s: string) => string): string {
  let [out, last] = ["", 0];
  for (const m of text.matchAll(labels)) {
    out += f(text.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + f(text.slice(last));
}
