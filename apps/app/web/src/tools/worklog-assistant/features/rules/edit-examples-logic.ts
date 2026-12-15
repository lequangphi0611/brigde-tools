import { formatWorklogDuration } from "../day/index.ts";
import { EDIT_EXAMPLE_FIELDS, type EditExampleDto, type EditExampleField, type EditExamplesDto, type ExampleFieldsDto } from "./api.ts";
import { examplesCopy } from "./rules-copy.ts";

/**
 * Logic thuần của khối "Ví dụ học từ lần sửa" (099 mục UI): trạng thái khối theo query, ô so sánh, dòng "Đã sửa", ngày worklog, đích focus
 * sau khi xoá.
 */

/** Lỗi tải ví dụ `404 not_found` (bộ vừa bị xoá ở nơi khác): khối không vẽ. */
export class EditExamplesGone extends Error {
  constructor() {
    super("edit examples: rule set not found");
    this.name = "EditExamplesGone";
  }
}

export type ExamplesBlockState =
  | { readonly kind: "hidden" }
  | { readonly kind: "loading" }
  | { readonly kind: "error" }
  | { readonly kind: "empty" }
  | { readonly kind: "ready"; readonly examples: readonly EditExampleDto[]; readonly max: number; readonly full: boolean };

/**
 * Trạng thái khối từ query: có dữ liệu thì luôn vẽ dữ liệu (tải lại nền lỗi giữ danh sách); chưa có dữ liệu: đang tải → `loading`, lỗi
 * `EditExamplesGone` → `hidden`, lỗi khác → `error`.
 */
export function examplesBlockStateOf(q: { readonly data: EditExamplesDto | undefined; readonly isError: boolean; readonly error: unknown }): ExamplesBlockState {
  if (q.data !== undefined) {
    const { examples, max } = q.data;
    return examples.length === 0 ? { kind: "empty" } : { kind: "ready", examples, max, full: examples.length >= max };
  }
  if (q.isError) return q.error instanceof EditExamplesGone ? { kind: "hidden" } : { kind: "error" };
  return { kind: "loading" };
}

/** Một ô của bảng so sánh: `text` `null` = trống ("—", đọc "trống"); Giờ theo `durationText` của bảng nháp ("2h", "1h 30m"). */
export function exampleCellText(field: EditExampleField, v: ExampleFieldsDto): string | null {
  if (field === "durationMinutes") return v.durationMinutes === null ? null : formatWorklogDuration(v.durationMinutes * 60);
  const raw = v[field];
  // `description` không bao giờ `null` (kiểu `string`) nhưng có thể là "" (dòng nháp chưa viết mô tả): vẽ như ô trống, không vẽ ô rỗng.
  return raw === null || raw === "" ? null : raw;
}

/** Dòng "Đã sửa: …" theo thứ tự cột; `changed` rỗng → `null` (không vẽ). */
export function changedLineOf(changed: readonly EditExampleField[]): string | null {
  const labels = EDIT_EXAMPLE_FIELDS.filter((f) => changed.includes(f)).map((f) => examplesCopy.column[f]);
  return labels.length === 0 ? null : examplesCopy.changed(labels);
}

/** `YYYY-MM-DD` → `DD/MM/YYYY`. */
export function worklogDayText(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Đích focus sau khi xoá ví dụ `deletedId` (danh sách trước khi xoá): nút Xoá của thẻ kế tiếp (dưới), hết thì thẻ trên, hết thẻ thì h2.
 * Bỏ qua thẻ đang chờ xoá (`pending`: nút bị vô hiệu, không nhận focus).
 */
export function focusAfterDelete(
  ids: readonly number[],
  deletedId: number,
  pending: ReadonlySet<number> = new Set(),
): { readonly kind: "delete"; readonly id: number } | { readonly kind: "heading" } {
  const usable = (id: number): boolean => id !== deletedId && !pending.has(id);
  const i = ids.indexOf(deletedId);
  const next = i < 0 ? ids.find(usable) : (ids.slice(i + 1).find(usable) ?? ids.slice(0, i).reverse().find(usable));
  return next === undefined ? { kind: "heading" } : { kind: "delete", id: next };
}

/** Bỏ ví dụ `id` khỏi dữ liệu đã tải (sau `200`/`404`, trước khi tải lại). */
export function withoutExample(data: EditExamplesDto | undefined, id: number): EditExamplesDto | undefined {
  return data === undefined ? undefined : { ...data, examples: data.examples.filter((e) => e.id !== id) };
}
