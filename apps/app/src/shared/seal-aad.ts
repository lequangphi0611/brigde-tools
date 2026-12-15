import type { SealContext } from "./ports/secret-cipher.port.ts";

/** Phần ngữ cảnh niêm phong sai dạng. */
export type SealContextPart = "namespace" | "field" | "subject";

/** Ngữ cảnh niêm phong sai dạng: lỗi lập trình (087, AC-4). Thông điệp chỉ nêu phần sai, không chứa giá trị hay bản rõ. */
export class InvalidSealContextError extends Error {
  constructor(readonly part: SealContextPart) {
    super(`invalid_seal_context:${part}`);
    this.name = "InvalidSealContextError";
  }
}

const NAMESPACE = /^[a-z][a-z0-9-]{0,31}$/;
const FIELD = /^[a-z][a-z0-9_]{0,31}$/;
const SUBJECT = /^[\x21-\x7e]{1,128}$/;

const matches = (re: RegExp, v: unknown): boolean => typeof v === "string" && re.test(v);

/** Ném `InvalidSealContextError` khi ngữ cảnh sai dạng (kernel kiểm dạng, không biết loại nào đang dùng). */
export function assertSealContext(context: SealContext): void {
  if (!matches(NAMESPACE, context?.kind?.namespace)) throw new InvalidSealContextError("namespace");
  if (!matches(FIELD, context.kind.field)) throw new InvalidSealContextError("field");
  if (!matches(SUBJECT, context.subject)) throw new InvalidSealContextError("subject");
}

/**
 * AAD của ngữ cảnh niêm phong (087, D-1): `bt-<namespace>:v1:<field>:<subject>` (UTF-8 ở adapter).
 * `namespace`, `field` không có `:` và `subject` đứng cuối, nên hai ngữ cảnh khác nhau luôn cho AAD khác nhau.
 * Đổi chuỗi này là đổi định dạng lưu: mọi giá trị đã niêm phong thành không mở được (fixture tương thích nằm ở context chủ).
 */
export function sealAad(context: SealContext): string {
  assertSealContext(context);
  return `bt-${context.kind.namespace}:v1:${context.kind.field}:${context.subject}`;
}
