import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevron } from "../../../../shared/ui/Icons.tsx";
import type { BoardDto } from "./api.ts";
import { chooseForToday } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { focusStayed } from "./focus.ts";
import { arrangement, arrangementKey, expandedAfterClick, focusAfterChoose, GROUP_SIZE, groupView, openByDefault, type Expanded, type Slots } from "./suggestion-list.ts";
import { refKey, suggest, takenRefs, taskCandidates, type Candidate, type SuggestionGroup, type SuggestionRef, type Suggestions } from "./suggestions.ts";
import { PlanStrip } from "./PlanStrip.tsx";
import { TodaySuggestions } from "./TodaySuggestions.tsx";
import { TodayStrip } from "./TodayStrip.tsx";
import type { PlanView } from "./today-logic.ts";
import styles from "./TodayStrip.module.css";
import { useNarrow } from "./use-narrow.ts";

interface TodayAreaProps extends Omit<ComponentProps<typeof TodayStrip>, "headExtra"> {
  /** Bảng như đang vẽ (đã áp lệnh đang gửi). */
  readonly board: BoardDto;
  readonly intents: ReadonlyMap<number, boolean>;
  /** Khu Ngày mai (194). */
  readonly plan: PlanView;
}

const GROUPS: readonly SuggestionGroup[] = ["soon", "important"];
const COLLAPSED: Expanded = { soon: false, important: false };

/** Đích lùi khi nút "Gợi ý (n)" cũng không còn. */
const stripTitle = (): HTMLElement | null => document.getElementById("todo-today-title");
const toggleButton = (): HTMLElement | null => document.querySelector('[data-testid="todo-suggestions-toggle"]');
const addButton = (ref: SuggestionRef): HTMLElement | null =>
  document.querySelector(`[data-testid="todo-suggestion"][data-kind="${ref.kind}"][data-id="${ref.id}"] [data-testid="todo-suggestion-add"]`);
/** ⋯ của mục trong dải; dải mới chỉ có việc gõ tay. */
const todayActions = (ref: SuggestionRef): HTMLElement | null => document.querySelector(`[data-testid="todo-today-item"][data-task="${ref.id}"] [data-testid="todo-today-actions"]`);

/** Chỗ focus phải tới sau lượt vẽ kế tiếp. */
interface FocusRequest {
  readonly group: SuggestionGroup;
  readonly index: number;
  /** Việc vừa bấm "Chọn"; `null` = nút đang giữ focus bị gỡ. */
  readonly chosen: SuggestionRef | null;
}

/**
 * Dải Hôm nay và khu gợi ý (151a). Trạng thái nhớ (danh sách của lần sắp gần nhất, mở hay gập, "Xem cả") đặt ở đây, không ở trang: trang mà
 * `setState` lúc vẽ thì không vẽ lại khi một lệnh Hôm nay bị từ chối (147 AC-14).
 */
export function TodayArea({ board, intents, plan, ...strip }: TodayAreaProps) {
  const { view, busy, signals, openMenu, onMenu } = strip;
  const day = view.day;
  const narrow = useNarrow();
  /** Lựa chọn mở, gập và "Xem cả" của người dùng chỉ sống trong ngày đó. */
  const [choice, setChoice] = useState<{ readonly day: string; readonly open: boolean } | null>(null);
  const [expandedOn, setExpandedOn] = useState<{ readonly day: string; readonly groups: Expanded } | null>(null);
  const expanded = expandedOn?.day === day ? expandedOn.groups : COLLAPSED;
  const open = choice?.day === day ? choice.open : openByDefault(narrow);

  const found: Suggestions = suggest(day, taskCandidates(board, intents), takenRefs(board));
  const key = arrangementKey(day, board.today.items, open);
  const [memory, setMemory] = useState<{ readonly key: string; readonly slots: Slots } | null>(null);
  let slots = memory?.slots;
  if (memory?.key !== key || slots === undefined) {
    slots = arrangement(found, expanded, day);
    // Chỉnh state ngay lúc vẽ (mẫu của React): component này vẽ lại liền, không qua một khung hình sai.
    setMemory({ key, slots });
  }

  const total = found.soon.length + found.important.length;
  const shown = open && slots.soon.length + slots.important.length > 0;
  const viewOf = (group: SuggestionGroup) => groupView(slots, found, group, expanded[group]);
  const groups = GROUPS.filter((g) => slots[g].length > 0).map((group) => ({ group, view: viewOf(group) }));

  const toggle = (): void => {
    // Gập lúc chỉ còn dòng giữ chỗ thì nút mất theo: focus về tiêu đề dải, như khi dải trống (147).
    if (shown && total === 0) stripTitle()?.focus();
    setChoice({ day, open: !shown });
    // Bấm nút luôn là một lần sắp lại, kể cả khi lựa chọn không đổi giá trị.
    setMemory(null);
  };

  const expand = (group: SuggestionGroup): void => {
    const view = viewOf(group);
    const next = { ...expanded, [group]: expandedAfterClick(view) };
    const sorted = arrangement(found, next, day)[group];
    setExpandedOn({ day, groups: next });
    setMemory({ key, slots: { ...slots, [group]: sorted } });
    // Không quá ba việc: hiện đủ rồi thì nút mất, focus sang "Chọn" của việc vừa hiện thêm.
    if (view.partial && view.total <= GROUP_SIZE) revealed.current = sorted.find((ref) => !slots[group].some((old) => refKey(old) === refKey(ref))) ?? sorted[0] ?? null;
  };

  const request = useRef<FocusRequest | null>(null);
  const revealed = useRef<SuggestionRef | null>(null);
  useLayoutEffect(() => {
    if (revealed.current === null) return;
    addButton(revealed.current)?.focus({ preventScroll: true });
    revealed.current = null;
  });
  useLayoutEffect(() => {
    const wanted = request.current;
    if (wanted === null) return;
    request.current = null;
    const next = shown ? focusAfterChoose(slots, found, wanted.group, wanted.index) : null;
    const target = next === null ? null : addButton(next);
    if (wanted.chosen === null) {
      if (focusStayed(null)) (target ?? toggleButton() ?? stripTitle())?.focus({ preventScroll: true });
      return;
    }
    const landed = target ?? todayActions(wanted.chosen);
    landed?.focus();
    placed.current = landed;
  });
  /** Chỗ vừa đưa focus tới sau "Chọn": lệnh lỗi mà focus còn ở đó thì trả về "Chọn" cũ. */
  const placed = useRef<HTMLElement | null>(null);

  const add = ({ ref, title }: Candidate, group: SuggestionGroup, index: number): void => {
    if (typeof ref.id !== "number") return;
    request.current = { group, index, chosen: ref };
    placed.current = null;
    const position = view.items.filter((r) => !r.done).length + 1;
    void chooseForToday({ day, taskId: ref.id, chosen: true }, todoCopy.addedToToday(title, position, position)).then((saved) => {
      if (saved) return;
      // Việc trở lại khu gợi ý sau lượt vẽ kế tiếp; người dùng đã sang chỗ khác thì không kéo focus.
      requestAnimationFrame(() => {
        if (focusStayed(null) || document.activeElement === placed.current) addButton(ref)?.focus();
      });
    });
  };

  const focusLost = (group: SuggestionGroup, index: number): void => {
    request.current ??= { group, index, chosen: null };
  };

  return (
    <div className={styles.zone}>
      <TodayStrip
        {...strip}
        headExtra={
          total > 0 || shown ? (
            <span className={styles.suggestions}>
              <Button variant="ghost" size="compact" data-testid="todo-suggestions-toggle" aria-expanded={shown} onClick={toggle}>
                {todoCopy.suggestToggle(total)}
                <IconChevron />
              </Button>
            </span>
          ) : null
        }
      />
      {shown ? (
        <div className={styles.aside}>
          <TodaySuggestions day={day} groups={groups} busy={busy} onAdd={add} onExpand={expand} onFocusLost={focusLost} />
        </div>
      ) : null}
      {/* Không có kế hoạch thì không vẽ gì, bố cục như cũ. */}
      {plan.items.length === 0 ? null : (
        <div className={styles.plan}>
          <PlanStrip plan={plan} today={day} signals={signals} openMenu={openMenu} onMenu={onMenu} busy={busy} />
        </div>
      )}
    </div>
  );
}
