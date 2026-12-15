import type { CopyOutcome } from "./api.ts";
import { sharedCopy } from "./shared-rules-copy.ts";

/** Độ dài tối đa tên bộ (094 D-3, code point). */
export const MAX_COPY_NAME = 100;

/** Khoá so trùng tên phía web (chỉ để gợi ý): NFC + trim + chữ thường như 094. Server mới quyết `duplicate_name`. */
const nameKey = (name: string): string => name.normalize("NFC").trim().toLowerCase();

/** Ghép `base` + `suffix`, cắt `base` (theo code point, bỏ khoảng trắng cuối) để cả chuỗi ≤ 100 ký tự. */
function withSuffix(base: string, suffix: string): string {
  const room = MAX_COPY_NAME - [...suffix].length;
  const points = [...base];
  const cut = points.length <= room ? base : points.slice(0, Math.max(0, room)).join("").trimEnd();
  return `${cut}${suffix}`;
}

/**
 * Tên gợi ý của hộp Copy (100 mục UI): "<tên>" nếu chưa trùng bộ nào của mình, rồi "<tên> (copy)", "<tên> (copy 2)", … Tên gốc bị cắt để cả
 * chuỗi ≤ 100 ký tự. Thuần.
 */
export function copyNameSuggestion(name: string, ownSets: ReadonlyArray<{ readonly name: string }>): string {
  const base = name.normalize("NFC").trim();
  const taken = new Set(ownSets.map((s) => nameKey(s.name)));
  const candidates = function* (): Generator<string> {
    yield withSuffix(base, "");
    yield withSuffix(base, " (copy)");
    for (let n = 2; ; n++) yield withSuffix(base, ` (copy ${n})`);
  };
  for (const candidate of candidates()) if (!taken.has(nameKey(candidate))) return candidate;
  return base;
}

/** Lỗi chung của hộp Copy (`worklog-shared-copy-error`, `data-error`); lỗi tên nằm dưới ô. */
export type CopyErrorKind = "too_many_rule_sets" | "share_changed" | "shared_content_invalid" | "app_error";
export interface CopyError {
  readonly kind: CopyErrorKind;
  readonly text: string;
}

/** Kết quả copy không thành công (trừ lỗi tên và `404`) → câu lỗi của hộp. */
export function copyErrorOf(outcome: CopyOutcome): CopyError | null {
  switch (outcome.kind) {
    case "too_many_rule_sets":
      return { kind: outcome.kind, text: sharedCopy.copyError.too_many_rule_sets(outcome.max) };
    case "share_changed":
    case "shared_content_invalid":
    case "app_error":
      return { kind: outcome.kind, text: sharedCopy.copyError[outcome.kind] };
    default:
      return null;
  }
}

/** Trạng thái trang (`data-state`): danh sách hoặc chi tiết. `404` / `?set` sai ở chi tiết là `ready` (Notice "không còn được share"). */
export type SharedPageState = "loading" | "ready" | "error";

export type DetailView = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "gone" } | { readonly kind: "ready" };

/** Chế độ chi tiết: `404` thắng dữ liệu cũ (bộ vừa tắt share); lỗi khác khi đã có dữ liệu thì giữ dữ liệu. */
export function detailViewOf(p: { readonly hasData: boolean; readonly gone: boolean; readonly isError: boolean }): DetailView {
  if (p.gone) return { kind: "gone" };
  if (p.hasData) return { kind: "ready" };
  return p.isError ? { kind: "error" } : { kind: "loading" };
}

export const pageStateOfDetail = (v: DetailView): SharedPageState => (v.kind === "loading" ? "loading" : v.kind === "error" ? "error" : "ready");

/** Chế độ danh sách. */
export function listStateOf(p: { readonly hasData: boolean; readonly isError: boolean }): SharedPageState {
  if (p.hasData) return "ready";
  return p.isError ? "error" : "loading";
}
