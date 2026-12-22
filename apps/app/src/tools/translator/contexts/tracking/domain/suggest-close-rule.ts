import { normalizeStatusName, type CloseRule } from "./close-rule.ts";

/** Field single select của board, như wizard nhìn thấy (tên + tên option theo thứ tự của GitHub). */
export interface SelectableField {
  readonly name: string;
  readonly options: readonly string[];
}

export interface CloseRuleSuggestion {
  readonly statusField: string | null;
  readonly closedStatuses: readonly string[];
}

const STATUS_FIELD_NAMES = new Set(["status", "ステータス", "状態"].map(normalizeStatusName));
const CLOSED_OPTION_NAMES = new Set(["done", "closed", "close", "resolved", "完了", "終了", "クローズ", "対応済み", "対応完了", "解決済み"].map(normalizeStatusName));

/**
 * Gợi ý quy tắc đóng (013b): field đầu tiên có tên thuộc nhóm "Status", option có tên thuộc nhóm "đã đóng".
 * Giữ nguyên tên gốc và thứ tự của GitHub. Không có field khớp → `{ null, [] }` (chỉ dùng trạng thái đóng của issue).
 */
export function suggestCloseRule(fields: readonly SelectableField[]): CloseRuleSuggestion {
  const field = fields.find((f) => STATUS_FIELD_NAMES.has(normalizeStatusName(f.name)));
  if (!field) return { statusField: null, closedStatuses: [] };
  return { statusField: field.name, closedStatuses: field.options.filter((o) => CLOSED_OPTION_NAMES.has(normalizeStatusName(o))) };
}

/**
 * `CloseRule` đầy đủ từ lựa chọn của wizard. `statusField = null` giữ invariant `CloseRule.statusField` là chuỗi
 * (`closedStatuses` rỗng thì không đọc field khi quét, `scanStatusField`). `closedStatuses` khử trùng theo tên chuẩn hoá, giữ lần đầu.
 */
export function toCloseRule(statusField: string | null, closedStatuses: readonly string[]): CloseRule {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const s of closedStatuses) {
    const key = normalizeStatusName(s);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(s);
  }
  return { statusField: statusField ?? "Status", closedStatuses: unique };
}

/**
 * (120b, D-2) Dạng lựa chọn của wizard từ `CloseRule` đã lưu (ngược của `toCloseRule`): `closedStatuses` rỗng → `statusField = null`
 * ("không dùng field").
 */
export function closeRuleChoice(rule: CloseRule): CloseRuleSuggestion {
  return rule.closedStatuses.length === 0 ? { statusField: null, closedStatuses: [] } : { statusField: rule.statusField, closedStatuses: [...rule.closedStatuses] };
}
