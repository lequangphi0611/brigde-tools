import { caseInsensitiveKey, charLength, hasControlChar, normalizeRuleText } from "./rule-text.ts";

/** Độ dài tối đa của tên bộ rule (094 D-3), theo code point sau chuẩn hoá. */
export const MAX_RULE_SET_NAME_LENGTH = 100;
/** Số bộ rule còn sống tối đa mỗi người (094 D-3, Câu hỏi 7). Bộ đã xoá không tính. */
export const MAX_RULE_SETS = 10;
/** Tên của bộ tạo ngầm (lưu lần đầu khi chưa có bộ nào) và của bộ có từ 093 (migration 0024) (094 D-3, Câu hỏi 6). */
export const DEFAULT_RULE_SET_NAME = "Bộ rule 1";

export type RuleSetNameError = "required" | "too_long" | "invalid_text";

export type RuleSetNameParse = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly code: RuleSetNameError };

/** Kiểm + chuẩn hoá tên bộ (094 D-3): NFC + trim; `invalid_text` → `required` → `too_long` (cùng thứ tự với chuỗi một dòng của 093). Thuần. */
export function parseRuleSetName(raw: string): RuleSetNameParse {
  const name = normalizeRuleText(raw);
  if (hasControlChar(name)) return { ok: false, code: "invalid_text" };
  if (name === "") return { ok: false, code: "required" };
  if (charLength(name) > MAX_RULE_SET_NAME_LENGTH) return { ok: false, code: "too_long" };
  return { ok: true, name };
}

/** Khoá so trùng tên bộ: NFC + trim + chữ thường (094 D-3). Hai tên trùng ⇔ hai khoá bằng nhau. */
export function ruleSetNameKey(name: string): string {
  return caseInsensitiveKey(normalizeRuleText(name));
}

/** Tên `name` (đã chuẩn hoá) trùng tên một bộ trong `others` (người gọi chỉ truyền bộ còn sống, không gồm bộ đang đổi tên). */
export function ruleSetNameTaken(name: string, others: ReadonlyArray<{ readonly name: string }>): boolean {
  const key = ruleSetNameKey(name);
  return others.some((other) => ruleSetNameKey(other.name) === key);
}
