import type { InspectFieldDto, InspectOkDto } from "./api.ts";

/** State form bước "Cột đã đóng": field đã chọn (null = không dùng field) và các option coi là đã đóng, theo thứ tự của GitHub. */
export interface RulesForm {
  readonly field: string | null;
  readonly closed: readonly string[];
}

type Suggestion = InspectOkDto["suggestion"];

const optionsOf = (fields: readonly InspectFieldDto[], name: string): readonly string[] => fields.find((f) => f.name === name)?.options ?? [];

/** Giữ đúng thứ tự option của field, bỏ option không có trong field. */
const inFieldOrder = (options: readonly string[], chosen: readonly string[]): string[] => options.filter((o) => chosen.includes(o));

/** Mặc định theo gợi ý của server; field gợi ý không có trong danh sách thì coi như không dùng field. */
export function initialRules(fields: readonly InspectFieldDto[], suggestion: Suggestion): RulesForm {
  const { statusField } = suggestion;
  if (statusField === null || !fields.some((f) => f.name === statusField)) return { field: null, closed: [] };
  return { field: statusField, closed: inFieldOrder(optionsOf(fields, statusField), suggestion.closedStatuses) };
}

/** Đổi field: bỏ chọn hết rồi áp gợi ý nếu field mới đúng là field được gợi ý. */
export function selectField(fields: readonly InspectFieldDto[], suggestion: Suggestion, name: string | null): RulesForm {
  if (name === null) return { field: null, closed: [] };
  if (name === suggestion.statusField) return initialRules(fields, suggestion);
  return { field: fields.some((f) => f.name === name) ? name : null, closed: [] };
}

export function toggleOption(form: RulesForm, fields: readonly InspectFieldDto[], option: string, checked: boolean): RulesForm {
  if (form.field === null) return form;
  const next = checked ? [...form.closed, option] : form.closed.filter((o) => o !== option);
  return { field: form.field, closed: inFieldOrder(optionsOf(fields, form.field), next) };
}

/** Phần gửi lên `POST /api/projects`: không field thì không có cột đóng (server từ chối `closed_without_field`). */
export function rulesPayload(form: RulesForm): { statusField: string | null; closedStatuses: string[] } {
  return form.field === null ? { statusField: null, closedStatuses: [] } : { statusField: form.field, closedStatuses: [...form.closed] };
}

export const NO_FIELD_SUMMARY = "Không dùng field";
export const NO_CLOSED_SUMMARY = "Chỉ dùng trạng thái đóng của issue";

/** Hai dòng "Field trạng thái" / "Cột đã đóng" của bước xác nhận. */
export function rulesSummary(form: RulesForm): { readonly field: string; readonly closed: string } {
  return {
    field: form.field ?? NO_FIELD_SUMMARY,
    closed: form.field !== null && form.closed.length > 0 ? form.closed.join(", ") : NO_CLOSED_SUMMARY,
  };
}
