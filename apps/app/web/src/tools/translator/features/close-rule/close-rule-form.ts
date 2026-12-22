import type { InspectFieldDto, RulesForm } from "../add-project/index.ts";

/** Quy tắc đóng đang lưu như `POST /api/projects/:seq/close-rule/inspect` trả (`statusField = null` = không dùng field). */
export interface SavedCloseRule {
  readonly statusField: string | null;
  readonly closedStatuses: readonly string[];
}

/** Tên đã lưu không còn trên board (D-6): field mất, hoặc một số cột mất khỏi field còn lại (theo thứ tự đang lưu). */
export type StaleNames =
  | { readonly kind: "field"; readonly field: string }
  | { readonly kind: "options"; readonly field: string; readonly options: readonly string[] };

/** So tên cột như poll (`normalizeStatusName` phía server: NFKC + trim + thường). */
const normalizeStatusName = (name: string): string => name.normalize("NFKC").trim().toLowerCase();

/** Cột đang lưu khớp trong field (tên hiện có trên GitHub, theo thứ tự của GitHub) và cột không còn (theo thứ tự đang lưu). */
function matchOptions(options: readonly string[], saved: readonly string[]): { readonly closed: string[]; readonly missing: string[] } {
  const savedKeys = new Set(saved.map(normalizeStatusName));
  const boardKeys = new Set(options.map(normalizeStatusName));
  return {
    closed: options.filter((o) => savedKeys.has(normalizeStatusName(o))),
    missing: saved.filter((s) => !boardKeys.has(normalizeStatusName(s))),
  };
}

/**
 * Form ban đầu của hộp sửa (D-6) = quy tắc đang lưu, không theo gợi ý. Field so đúng chữ (poll tìm field theo tên nguyên văn); field
 * không còn → không field nào + cảnh báo; cột không còn → bỏ khỏi form + cảnh báo.
 */
export function initialEditRules(fields: readonly InspectFieldDto[], rule: SavedCloseRule): { readonly form: RulesForm; readonly stale: StaleNames | null } {
  if (rule.statusField === null) return { form: { field: null, closed: [] }, stale: null };
  const field = fields.find((f) => f.name === rule.statusField);
  if (field === undefined) return { form: { field: null, closed: [] }, stale: { kind: "field", field: rule.statusField } };
  const { closed, missing } = matchOptions(field.options, rule.closedStatuses);
  return { form: { field: field.name, closed }, stale: missing.length > 0 ? { kind: "options", field: field.name, options: missing } : null };
}

/**
 * Đổi field trong hộp (UI-4, GATE 2 điểm 2): "Không dùng field" → `{ null, [] }`; lại đúng field đang lưu → các cột đang lưu còn trên board;
 * field khác → chưa cột nào (không chọn sẵn theo gợi ý như wizard).
 */
export function selectFieldForEdit(fields: readonly InspectFieldDto[], rule: SavedCloseRule, name: string | null): RulesForm {
  if (name === null) return { field: null, closed: [] };
  if (name === rule.statusField) return initialEditRules(fields, rule).form;
  return { field: fields.some((f) => f.name === name) ? name : null, closed: [] };
}
