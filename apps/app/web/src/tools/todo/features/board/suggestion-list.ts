import { refKey, type Candidate, type SuggestionGroup, type SuggestionRef, type Suggestions } from "./suggestions.ts";

/**
 * Khu gợi ý trên màn (151a). Thuần. Danh sách đứng yên giữa hai lần sắp: khu nhớ các tham chiếu của lần sắp gần nhất, chỉ sắp lại khi khoá
 * đổi. Tên và lý do vẫn theo bảng mới nhất; việc thôi đủ điều kiện để lại dòng giữ chỗ nên bảng sticky bên dưới không nhích. Việc chỉ đổi nhóm
 * (được đặt hạn, hay việc có cờ bị bỏ hạn) thì ở lại chỗ cũ tới lần sắp lại.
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

/** Thu gọn mà ba việc đầu đều quá hạn thì chỗ thứ ba dành cho việc hạn hôm nay, để nó không bị che. `list` xếp theo hạn. */
function withDueToday(list: readonly Candidate[], expanded: boolean, day: string): SuggestionRef[] {
  const slots = slotsOf(list, expanded);
  if (expanded || list.slice(0, GROUP_SIZE).some((c) => c.due === day)) return slots;
  const today = list.find((c) => c.due === day);
  return today === undefined ? slots : [...slots.slice(0, GROUP_SIZE - 1), today.ref];
}

/** Một lần sắp lại. `day`: hôm nay theo server. */
export const arrangement = (found: Suggestions, expanded: Expanded, day: string): Slots => ({
  soon: withDueToday(found.soon, expanded.soon, day),
  important: slotsOf(found.important, expanded.important),
});

export type SuggestionRow = { readonly kind: "item"; readonly candidate: Candidate } | { readonly kind: "gone"; readonly ref: SuggestionRef };

export interface GroupView {
  readonly rows: readonly SuggestionRow[];
  /** "a trên b": a việc còn hiện, b việc đang đủ điều kiện. */
  readonly shown: number;
  readonly total: number;
  /** Còn việc chưa hiện (quá ba, hay việc mới chờ sắp lại): ghi "a trên b", nút là "Xem cả b". */
  readonly partial: boolean;
  /** Có nút: "Xem cả n" khi `partial`, không thì "Thu gọn". */
  readonly expandable: boolean;
}

const otherOf = (group: SuggestionGroup): SuggestionGroup => (group === "soon" ? "important" : "soon");

/** Việc đã sang nhóm kia vẫn hiện ở chỗ cũ, trừ khi nhóm kia vừa sắp lại ("Xem cả n") và đã nhận nó. */
export function groupView(slots: Slots, found: Suggestions, group: SuggestionGroup, expanded: boolean): GroupView {
  const other = otherOf(group);
  const own = new Map(found[group].map((c) => [refKey(c.ref), c]));
  const taken = new Set(slots[other].map(refKey));
  const moved = new Map(found[other].filter((c) => !taken.has(refKey(c.ref))).map((c) => [refKey(c.ref), c]));
  const rows = slots[group].map((ref): SuggestionRow => {
    const candidate = own.get(refKey(ref)) ?? moved.get(refKey(ref));
    return candidate === undefined ? { kind: "gone", ref } : { kind: "item", candidate };
  });
  const shown = slots[group].filter((ref) => own.has(refKey(ref))).length;
  const total = found[group].length;
  const partial = shown < total;
  return { rows, shown, total, partial, expandable: partial || (expanded && total > GROUP_SIZE) };
}

/** Bấm nút của nhóm: còn thiếu thì hiện đủ, đủ rồi thì thu gọn. Không quá ba việc thì sắp lại thường đã đủ, không cần nhớ "Xem cả". */
export const expandedAfterClick = ({ partial, total }: GroupView): boolean => partial && total > GROUP_SIZE;

/**
 * Việc nhận focus ở "Chọn" khi dòng thứ `index` của `group` không còn nút (vừa được chọn, hay thành dòng giữ chỗ): dòng còn việc từ chỗ đó
 * trở xuống, không có thì nhóm kia, không còn nữa thì việc phía trên. `null` = hết gợi ý.
 */
export function focusAfterChoose(slots: Slots, found: Suggestions, group: SuggestionGroup, index: number): SuggestionRef | null {
  const present = (of: SuggestionGroup, from = 0): SuggestionRef[] =>
    groupView(slots, found, of, false)
      .rows.slice(from)
      .flatMap((row) => (row.kind === "item" ? [row.candidate.ref] : []));
  return present(group, index)[0] ?? present(otherOf(group))[0] ?? present(group).at(-1) ?? null;
}
