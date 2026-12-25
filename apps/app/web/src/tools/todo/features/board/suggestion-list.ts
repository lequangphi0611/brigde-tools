import { refKey, type Candidate, type SuggestionGroup, type SuggestionRef, type Suggestions } from "./suggestions.ts";

/**
 * Khu gợi ý trên màn (151a). Thuần. Danh sách đứng yên giữa hai lần sắp: khu nhớ các tham chiếu của lần sắp gần nhất, chỉ sắp lại khi khoá
 * đổi. Tên và lý do vẫn theo bảng mới nhất; việc thôi đủ điều kiện để lại dòng giữ chỗ nên bảng sticky bên dưới không nhích.
 */

/** Số việc mỗi nhóm khi chưa bấm "Xem cả n". */
export const GROUP_SIZE = 3;
/** Dải đủ chừng này mục (kể cả đã xong) thì khu mặc định gập, như danh sách việc hôm trước (147). */
const FOLDS_AT = 3;

export const openByDefault = (todayCount: number, narrow: boolean): boolean => !narrow && todayCount < FOLDS_AT;

/** Khoá sắp lại: ngày, các mục Hôm nay (không kể thứ tự) và mở hay gập. */
export const arrangementKey = (day: string, todayItems: readonly SuggestionRef[], open: boolean): string =>
  [day, open ? "open" : "closed", ...todayItems.map(refKey).sort()].join("|");

export type Slots = Readonly<Record<SuggestionGroup, readonly SuggestionRef[]>>;

export type Expanded = Readonly<Record<SuggestionGroup, boolean>>;

const slotsOf = (list: readonly Candidate[], expanded: boolean): SuggestionRef[] => (expanded ? list : list.slice(0, GROUP_SIZE)).map((c) => c.ref);

export const arrangement = (found: Suggestions, expanded: Expanded): Slots => ({
  soon: slotsOf(found.soon, expanded.soon),
  important: slotsOf(found.important, expanded.important),
});

export type SuggestionRow = { readonly kind: "item"; readonly candidate: Candidate } | { readonly kind: "gone"; readonly ref: SuggestionRef };

export interface GroupView {
  readonly rows: readonly SuggestionRow[];
  /** "a trên b": a việc còn hiện, b việc đang đủ điều kiện. */
  readonly shown: number;
  readonly total: number;
  readonly partial: boolean;
  /** Có nút "Xem cả n" hoặc "Thu gọn". */
  readonly expandable: boolean;
}

/** `eligible`: việc đang đủ điều kiện của chính nhóm này; việc đã sang nhóm kia cũng là "không còn" ở đây. */
export function groupView(slots: readonly SuggestionRef[], eligible: readonly Candidate[], expanded: boolean): GroupView {
  const byKey = new Map(eligible.map((c) => [refKey(c.ref), c]));
  const rows = slots.map((ref): SuggestionRow => {
    const candidate = byKey.get(refKey(ref));
    return candidate === undefined ? { kind: "gone", ref } : { kind: "item", candidate };
  });
  const shown = rows.filter((r) => r.kind === "item").length;
  const total = eligible.length;
  const expandable = total > GROUP_SIZE;
  return { rows, shown, total, expandable, partial: expandable && shown < total };
}

/**
 * Việc nhận focus ở "Chọn" khi dòng thứ `index` của `group` không còn nút (vừa được chọn, hay thành dòng giữ chỗ): dòng còn việc từ chỗ đó
 * trở xuống, không có thì nhóm kia, không còn nữa thì việc phía trên. `null` = hết gợi ý.
 */
export function focusAfterChoose(slots: Slots, found: Suggestions, group: SuggestionGroup, index: number): SuggestionRef | null {
  const other: SuggestionGroup = group === "soon" ? "important" : "soon";
  const present = (of: SuggestionGroup, from = 0): SuggestionRef[] => {
    const eligible = new Set(found[of].map((c) => refKey(c.ref)));
    return slots[of].slice(from).filter((ref) => eligible.has(refKey(ref)));
  };
  return present(group, index)[0] ?? present(other)[0] ?? present(group).at(-1) ?? null;
}
