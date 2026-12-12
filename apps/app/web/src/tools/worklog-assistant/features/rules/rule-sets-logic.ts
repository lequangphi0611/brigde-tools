import type { RuleSetOpOutcome, RuleSetSummaryDto } from "./api.ts";
import { setCopy } from "./rules-copy.ts";

/**
 * Logic thuần của phần "nhiều bộ rule" trên trang rule (094 D-7, mục UI): phân tích `?set`, trạng thái trang theo hai query, thanh chọn bộ,
 * tên gợi ý, câu lỗi tên / lỗi thao tác. Component chỉ render kết quả.
 */

/** Tối đa 10 bộ còn sống mỗi người (094 D-3; server vẫn chặn `409 too_many_rule_sets`). */
export const MAX_RULE_SETS = 10;

export type SetParam = { readonly kind: "active" } | { readonly kind: "id"; readonly id: number } | { readonly kind: "invalid" };

/**
 * `?set` của route (giữ nguyên văn: bộ phân tích search mặc định đọc `?set=5` thành số 5). Vắng → bộ đang dùng; số nguyên dương (dạng
 * thập phân, không số 0 đầu, an toàn) → id; còn lại (`abc`, `0`, `1.5`, rỗng) → không tìm thấy bộ.
 */
export function setParamOf(raw: string | number | boolean | undefined): SetParam {
  if (raw === undefined) return { kind: "active" };
  const s = String(raw);
  if (!/^[1-9][0-9]{0,14}$/.test(s)) return { kind: "invalid" };
  const id = Number(s);
  return Number.isSafeInteger(id) ? { kind: "id", id } : { kind: "invalid" };
}

export type RulesPageState = "loading" | "load_error" | "not_found" | "ready";

/**
 * `data-state` của trang khi xem một bộ: cần cả danh sách bộ và chi tiết bộ. Chi tiết `404` ở lần tải đầu → `not_found`; đã có dữ liệu thì
 * lỗi tải lại nền (kể cả 404) không đổi trang.
 */
export function rulesPageStateOf(p: {
  readonly listReady: boolean;
  readonly listFailed: boolean;
  readonly detailReady: boolean;
  readonly detailFailed: boolean;
  readonly detailNotFound: boolean;
}): RulesPageState {
  if (p.detailReady && p.listReady) return "ready";
  if (!p.detailReady && p.detailNotFound) return "not_found";
  if ((!p.listReady && p.listFailed) || (!p.detailReady && p.detailFailed)) return "load_error";
  return "loading";
}

/** Bộ đang dùng trong danh sách (`null` khi chưa có bộ nào). */
export const activeSetIdOf = (sets: readonly RuleSetSummaryDto[]): number | null => sets.find((s) => s.active)?.id ?? null;

/** Khoá so trùng tên phía web (chỉ để gợi ý tên): NFC + trim + chữ thường. Server mới là nơi quyết `duplicate_name`. */
const nameKey = (name: string): string => name.normalize("NFC").trim().toLowerCase();

/** Tên gợi ý của hộp "Bộ mới": "Bộ rule N", N = số bộ còn sống + 1, tăng tới khi không trùng tên bộ nào. */
export function suggestedSetName(sets: readonly RuleSetSummaryDto[]): string {
  const taken = new Set(sets.map((s) => nameKey(s.name)));
  let n = sets.length + 1;
  while (taken.has(nameKey(setCopy.dialog.suggestedName(n)))) n++;
  return setCopy.dialog.suggestedName(n);
}

export interface SetOption {
  readonly value: string;
  readonly text: string;
  readonly disabled: boolean;
}

export interface SetBarModel {
  readonly options: readonly SetOption[];
  /** Bộ đang xem là bộ đang dùng (badge "Đang dùng"). */
  readonly viewedActive: boolean;
  /** Bộ đang xem không còn trong danh sách (đã xoá ở nơi khác) hoặc lưu đã gặp `404 rule_set_not_found`. */
  readonly viewedDeleted: boolean;
  readonly showActivate: boolean;
  readonly renameDisabled: boolean;
  readonly deleteDisabled: boolean;
  /** Câu lý do "Xoá bộ" vô hiệu (đang dùng và còn bộ khác). */
  readonly deleteHint: boolean;
  /** Đủ 10 bộ: "Bộ mới" vô hiệu + câu. */
  readonly full: boolean;
  /** Câu dưới thanh: bộ đang dùng nghĩa là gì / bộ đang dùng là bộ nào. */
  readonly note: string | null;
  readonly viewedName: string | null;
  readonly activeName: string | null;
  readonly onlySet: boolean;
}

/**
 * Thanh chọn bộ (mục UI 094). `viewedName`: tên đã biết của bộ đang xem (để vẫn có mục "<tên> (đã xoá)" khi bộ không còn trong danh sách).
 * `busy`: đang lưu form hoặc đang chạy một thao tác bộ (cả thanh vô hiệu, component lo `disabled` của ô chọn).
 */
export function setBarModel(p: {
  readonly sets: readonly RuleSetSummaryDto[];
  readonly viewedId: number | null;
  readonly viewedName: string | null;
  readonly gone: boolean;
}): SetBarModel {
  const viewed = p.viewedId === null ? undefined : p.sets.find((s) => s.id === p.viewedId);
  const active = p.sets.find((s) => s.active);
  const viewedDeleted = p.viewedId !== null && (p.gone || viewed === undefined);
  const viewedActive = !viewedDeleted && viewed?.active === true;
  const name = viewed?.name ?? p.viewedName;
  const options: SetOption[] = p.sets
    .filter((s) => !(viewedDeleted && s.id === p.viewedId))
    .map((s) => ({ value: String(s.id), text: s.active ? setCopy.bar.optionActive(s.name) : s.name, disabled: false }));
  if (viewedDeleted && name !== null) options.push({ value: String(p.viewedId), text: setCopy.bar.optionDeleted(name), disabled: true });
  const others = p.sets.length > 1;
  return {
    options,
    viewedActive,
    viewedDeleted,
    showActivate: !viewedActive && !viewedDeleted && viewed !== undefined,
    renameDisabled: viewedDeleted || viewed === undefined,
    deleteDisabled: viewedDeleted || viewed === undefined || (viewedActive && others),
    deleteHint: viewedActive && others,
    full: p.sets.length >= MAX_RULE_SETS,
    note: viewedDeleted ? null : viewedActive ? setCopy.bar.viewingActive : active !== undefined ? setCopy.bar.viewingOther(active.name) : null,
    viewedName: name,
    activeName: active?.name ?? null,
    onlySet: p.sets.length === 1,
  };
}

/** Câu lỗi tên trong hộp Bộ mới / Đổi tên. */
export function nameErrorText(code: string): string {
  switch (code) {
    case "required":
    case "too_long":
    case "invalid_text":
    case "duplicate_name":
      return setCopy.nameError[code];
    default:
      return setCopy.nameError.unknown;
  }
}

export type SetOp = "new" | "rename" | "delete" | "activate";

/** Lỗi một thao tác bộ (dòng `worklog-rules-set-error`). `openActive`: kèm link "Mở bộ đang dùng" (404). */
export interface SetOpError {
  readonly code: "app_error" | "not_found" | "rule_set_active" | "too_many_rule_sets";
  readonly text: string;
  readonly openActive: boolean;
}

/** Kết quả không thành công của thao tác (trừ lỗi tên) → dòng lỗi; `null` khi thành công, khi là lỗi tên, hoặc khi coi như xong (xoá gặp 404). */
export function setOpErrorOf(op: SetOp, outcome: RuleSetOpOutcome<unknown>): SetOpError | null {
  switch (outcome.kind) {
    case "ok":
    case "name_error":
      return null;
    case "too_many_rule_sets":
      return { code: "too_many_rule_sets", text: setCopy.opError.tooMany(outcome.max), openActive: false };
    case "rule_set_active":
      return { code: "rule_set_active", text: setCopy.opError.ruleSetActive, openActive: false };
    case "not_found":
      // Xoá gặp 404: bộ đã bị xoá ở nơi khác, coi như xoá xong (GATE 2 điểm 6).
      return op === "delete" ? null : { code: "not_found", text: setCopy.opError.notFound, openActive: true };
    case "app_error":
      return { code: "app_error", text: setCopy.opError.appError[op], openActive: false };
  }
}
