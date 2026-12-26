import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPencil, IconTrash, IconTurn, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { ActionRow, refocusAfterVanish } from "./ActionRow.tsx";
import { BottomStrip } from "./BottomStrip.tsx";
import { ChildFooter, type ChildFooterState } from "./ChildFooter.tsx";
import { arrangeTargets, canFinish, checkTaskTitle, doneSection, focusAfterDelete, holdEditing, MAX_OPEN_TASKS, menuKeys, retryableKeys, topTarget, type StickyView, type TaskRowView } from "./board-logic.ts";
import { chooseForToday, chooseImportant, deleteSticky, deleteTask, moveTask, openChild, reorderSticky, reorderTask, whyHidden } from "./board-writes.ts";
import { newClientKey } from "./client-key.ts";
import { branchOfSticky, branchOfTask, progressOf, type ShownSticky, type StickyOrigin } from "./board-tree.ts";
import { todoCopy } from "./copy.ts";
import { focusStayed, goToParentRow, goToSticky, inRow } from "./focus.ts";
import { heldKeys } from "./held-keys.ts";
import { MoreButton } from "./MoreButton.tsx";
import { MoveButtons, type StickyMove } from "./MoveButtons.tsx";
import { useMoveButtonInView } from "./use-move-button-in-view.ts";
import type { Spot } from "./api.ts";
import { checkPaste, pasteRoom, splitPaste, type PasteCheck, type PasteLine } from "./paste-lines.ts";
import { PasteBox } from "./PasteBox.tsx";
import { enterAction, isCancelKey } from "./quick-add-keys.ts";
import menuStyles from "./ActionRow.module.css";
import styles from "./StickyCard.module.css";
import { dayLabel, taskPlanOf, taskTodayOf, type PlanView, type TodayView } from "./today-logic.ts";
import { StickyEditForm } from "./StickyEditForm.tsx";
import type { TaskSignal } from "./signal-logic.ts";
import { TaskRow, type RowChild, type RowEdit } from "./TaskRow.tsx";
import { useStickyKeep } from "./use-sticky-keep.ts";
import { useStickyScroll, type RevealRows } from "./use-sticky-scroll.ts";
import { MenuItem, MenuSeparator, StickyOrderItems, type RowArrange, type RowMark, type RowOpener, type RowPlan, type RowToday } from "./TaskArrange.tsx";

interface StickyCardProps {
  readonly sticky: ShownSticky;
  readonly others: readonly ShownSticky[];
  /** Id các sticky đang hiện theo thứ tự: "Lên trước", "Xuống sau" và việc gốc được miễn gập (158). */
  readonly order: readonly number[];
  /** Việc gốc của sticky con (158); `null` = sticky chủ đề. `done` theo server, `ticking`, `failed` là của lần tick việc gốc. */
  readonly root: { readonly done: boolean; readonly ticking: boolean; readonly failed: boolean } | null;
  readonly onFinishRoot: () => void;
  /** Câu lỗi cạnh nút của việc gốc `taskId` hiện hay mất. */
  readonly onFinishError: (taskId: number, shown: boolean) => void;
  /** Việc gốc đã xong, không còn việc chưa xong (158): thẻ chỉ còn hiện vì đang được giữ. */
  readonly closed: boolean;
  /** Còn lần tick đang gửi trong sticky này. */
  readonly ticking: boolean;
  /** Một sticky bên dưới đang giữ thứ chưa lưu: thẻ này cũng được giữ (158). */
  readonly heldBelow: boolean;
  readonly onKeep: (stickyId: number, keep: boolean) => void;
  /** Id việc gốc → sticky con (157), của cây đầy đủ, kể cả sticky con đang ẩn. */
  readonly childOf: ReadonlyMap<number, ShownSticky>;
  /** Vừa mở xong sticky con: trang đưa con trỏ tới đó. */
  readonly onChildOpened: (stickyId: number) => void;
  /** Thẻ sticky con này bị gỡ (xoá, hay ẩn) lúc đang giữ focus: trang đưa con trỏ về dòng việc gốc sau khi vẽ lại. */
  readonly onReturnToRoot: (from: StickyOrigin) => void;
  /** Khoá của menu đang mở trên cả bảng (`menuKeys`). */
  readonly openMenu: string | null;
  readonly onMenu: Dispatch<SetStateAction<string | null>>;
  readonly view: StickyView;
  /** Dải Hôm nay đang hiện: nút và dấu số của từng dòng suy ra từ đây. */
  readonly today: TodayView;
  /** Kế hoạch ngày mai (194). */
  readonly plan: PlanView;
  /** Cờ và hạn theo id việc (150a). */
  readonly signals: ReadonlyMap<number, TaskSignal>;
  /** Đang gửi một lệnh sắp xếp, chuyển hay Hôm nay: các nút báo bận. */
  readonly arranging: boolean;
  /** Tên việc của lần tick lỗi gần nhất trong sticky này. */
  readonly tickError: string | null;
  /** Mở hay đóng form sửa: trang cần biết để báo khi sticky đang sửa biến mất (AC-29). */
  readonly onStickyEditing: (stickyId: number, editing: boolean) => void;
  readonly focusQuickAdd: boolean;
  readonly onQuickAddFocused: () => void;
  readonly onAdd: (clientKey: string, title: string) => void;
  readonly onToggle: (taskId: number, title: string, done: boolean) => void;
  readonly onRetry: (clientKey: string) => void;
  readonly onRetryAll: (clientKeys: readonly string[]) => void;
  readonly onDiscard: (clientKey: string) => void;
  /** Chỗ và thứ tự chồng trên bảng tự do (159); không có khi là lưới. */
  readonly place?: CSSProperties | undefined;
  /** Bảng tự do: chỗ đang vẽ và bốn nút dời, thay "Lên trước", "Xuống sau"; `null` ở lưới. */
  readonly free?: { readonly spot: Spot; readonly move: StickyMove } | null;
  /** Chỗ cho sticky con sắp mở (159); `undefined` = bảng đang là lưới. */
  readonly childSpot: () => Spot | undefined;
  /** Đang bị kéo (159). */
  readonly dragging?: boolean;
}

/** Một sticky: dải tên, ô ghi nhanh đứng yên, rồi vùng cuộn (việc chưa xong, rồi "Đã xong"). */
export function StickyCard({ sticky, others, closed, ticking, heldBelow, onKeep, childOf, onChildOpened, onReturnToRoot, root, onFinishRoot, onFinishError, order, openMenu, onMenu, view, today, plan, signals, arranging, tickError, focusQuickAdd, onStickyEditing, onQuickAddFocused, onAdd, onToggle, onRetry, onRetryAll, onDiscard, place, free = null, childSpot, dragging = false }: StickyCardProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pasteFailure, setPasteFailure] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Đoạn nhiều dòng vừa dán, đang hỏi trước khi ghi. */
  const [paste, setPaste] = useState<{ readonly lines: readonly PasteLine[]; readonly titles: readonly string[] } | null>(null);
  /** Màu đang chọn trong form sửa; `null` = không sửa. */
  const [editColor, setEditColor] = useState<number | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const focusMore = useRef(false);
  const sectionRef = useRef<HTMLElement>(null);
  const [doneExpanded, setDoneExpanded] = useState(false);
  /** Dòng đang sửa tên hay nhập hạn (khoá phía client → bản chụp lúc mở ô, kèm loại ô). Ô nào cũng tính vào `writing`. */
  const [editing, setEditing] = useState<ReadonlyMap<string, TaskRowView & { readonly edit: RowEdit }>>(new Map());
  const held = holdEditing(view, editing);
  /** Việc gốc đã xong: có sticky con đang hiện thì không bị gập; sticky con đã ẩn thì gập như thường, mở "Đã xong" mới luôn thấy (158). */
  const roots = held.done.flatMap((r) => {
    const child = r.taskId === null ? undefined : childOf.get(r.taskId);
    return child === undefined ? [] : [{ clientKey: r.clientKey, shown: order.includes(child.id) }];
  });
  const shownRoots = roots.filter((r) => r.shown).map((r) => r.clientKey);
  const allRoots: ReadonlySet<string> = new Set(roots.map((r) => r.clientKey));
  const done = doneSection(held, doneExpanded, new Set([...editing.keys(), ...shownRoots]), allRoots);
  const { from } = sticky;
  const menuKey = menuKeys.sticky(sticky.id);
  const menuOpen = openMenu === menuKey;

  useEffect(() => {
    if (editColor !== null || !focusMore.current) return;
    focusMore.current = false;
    moreRef.current?.focus();
  }, [editColor]);

  /** Chữ chỉ nằm ở thẻ này hay ở hàng chờ ghi: gỡ thẻ là mất, hoặc không còn thấy (158). */
  const writing = text.trim() !== "" || editing.size > 0 || paste !== null;
  const unsavedText = writing || view.waitingCount > 0;
  const releaseOnBlur = useStickyKeep(sectionRef, { stickyId: sticky.id, closed, holds: unsavedText || ticking || heldBelow, onKeep });

  const footer: ChildFooterState | null =
    closed && unsavedText
      ? { kind: "held" }
      : from !== null && root !== null && canFinish({ rootDone: root.done, progress: progressOf(sticky), waitingCount: view.waitingCount, ticking, writing })
        ? {
            kind: "finish",
            doneCount: sticky.doneCount,
            title: sticky.name,
            busy: root.ticking,
            failed: root.failed,
            onFinish: onFinishRoot,
            onErrorShown: () => {
              onFinishError(from.taskId, true);
              return () => onFinishError(from.taskId, false);
            },
            // Cả thẻ bị gỡ (đã ẩn) thì ô ghi nhanh không còn trong trang: effect bên dưới lo đưa focus đi.
            onFocusLost: () =>
              queueMicrotask(() => {
                const input = inputRef.current;
                if (input?.isConnected && focusStayed(sectionRef.current)) input.focus({ preventScroll: true });
              }),
          }
        : null;

  /** Thẻ sticky con bị gỡ lúc đang giữ focus: về ⋯ của việc gốc, không để focus rơi về đầu trang. */
  const leaving = useRef({ from, onReturnToRoot });
  leaving.current = { from, onReturnToRoot };
  useLayoutEffect(() => {
    const section = sectionRef.current;
    return () => {
      const { from, onReturnToRoot } = leaving.current;
      if (from !== null && section?.contains(document.activeElement)) onReturnToRoot(from);
    };
  }, []);

  const stopEdit = (): void => {
    focusMore.current = focusStayed(sectionRef.current);
    setEditColor(null);
    onStickyEditing(sticky.id, false);
  };
  /** Các dòng vừa ghi, vừa dán hay vừa đổi chỗ, cần cuộn tới trong vùng cuộn của sticky. */
  const revealRows = useRef<RevealRows | null>(null);
  const { scrollerRef, contentRef, strip, onScroll, jumpToDone, scrollBelow } = useStickyScroll(revealRows, order.join(","));

  useMoveButtonInView(sectionRef, sticky.id, free?.spot ?? null);

  useEffect(() => {
    if (!focusQuickAdd) return;
    inputRef.current?.focus();
    onQuickAddFocused();
  }, [focusQuickAdd, onQuickAddFocused]);

  const submit = (raw: string): void => {
    const title = checkTaskTitle(raw);
    if (title.kind === "empty") return;
    if (title.kind === "too_long") return setError(todoCopy.titleTooLong(title.length));
    if (view.openCount >= MAX_OPEN_TASKS) return setError(todoCopy.taskLimit);
    const clientKey = newClientKey();
    revealRows.current = { first: clientKey, last: clientKey };
    setError(null);
    setText("");
    onAdd(clientKey, title.text);
  };

  const pasteError = (check: Exclude<PasteCheck, { kind: "ok" }>): string => {
    if (check.kind === "too_long") return todoCopy.pasteLineTooLong(check.line, check.length);
    return check.room === 0 ? todoCopy.taskLimit : todoCopy.pasteNoRoom(check.room, check.count);
  };
  /** Kiểm đoạn dán; không ghi được thì nói lý do và không hỏi. */
  const checkedPaste = (lines: readonly PasteLine[]): readonly string[] | null => {
    const check = checkPaste(lines, pasteRoom(view.openCount));
    if (check.kind === "ok") {
      setPasteFailure(null);
      return check.titles;
    }
    setPaste(null);
    setPasteFailure(pasteError(check));
    inputRef.current?.focus();
    return null;
  };
  const cancelPaste = (): void => {
    setPaste(null);
    setPasteFailure(null);
    inputRef.current?.focus();
  };
  const confirmPaste = (): void => {
    if (paste === null) return;
    // Số còn chỗ có thể đã đổi trong lúc đang hỏi.
    const titles = checkedPaste(paste.lines);
    if (titles === null) return;
    const keys = titles.map(() => newClientKey());
    // Cho thấy từ dòng đầu vừa dán, không nhảy tới dòng cuối.
    revealRows.current = { first: keys[0]!, last: keys.at(-1)! };
    titles.forEach((title, i) => onAdd(keys[i]!, title));
    setPaste(null);
    inputRef.current?.focus();
  };
  const cancelOnEscape = (event: KeyboardEvent<HTMLDivElement>): void => {
    const { key, keyCode, repeat, isComposing } = event.nativeEvent;
    if ((paste === null && pasteFailure === null) || !isCancelKey({ key, keyCode, repeat, isComposing })) return;
    event.preventDefault();
    cancelPaste();
  };
  const retryable = retryableKeys(view);

  /** "Thử lại" / "Bỏ" làm nút biến mất: đưa focus về ô ghi nhanh, không để rơi về đầu trang. */
  const thenFocusQuickAdd = (act: (clientKey: string) => void) => (clientKey: string) => {
    act(clientKey);
    inputRef.current?.focus({ preventScroll: true });
  };
  const retry = thenFocusQuickAdd(onRetry);
  const discard = thenFocusQuickAdd(onDiscard);
  /** Chỉ đóng nếu vẫn là menu của thứ này: người dùng có thể đã mở menu khác. */
  const closeMenu = (key: string): void => onMenu((open) => (open === key ? null : open));

  /** Các dòng đang rời sticky bằng lệnh của chính tab này: `leaveRow` lo focus, không phải đường "dòng mất lúc menu mở". */
  const [leavingRows] = useState(heldKeys);

  /**
   * Cho dòng `clientKey` rời sticky (xoá, chuyển đi, hay đổi chỗ mà hoá ra đã bị xoá ở nơi khác): rời thật thì đóng menu và đưa focus tới ⋯ của dòng kế (không còn thì ô ghi
   * nhanh), trừ khi người dùng đã sang chỗ khác.
   */
  const leaveRow = async (clientKey: string, act: () => Promise<boolean>): Promise<void> => {
    const next = focusAfterDelete([...held.open, ...done.rows], clientKey);
    const release = leavingRows.hold(clientKey);
    // Giữ khoá tới khi dời focus xong: dòng có thể rời trang giữa chừng, và lúc đó chưa được coi là "mất lúc menu mở".
    try {
      if (!(await act())) return;
      closeMenu(menuKeys.task(sticky.id, clientKey));
      const section = sectionRef.current;
      if (!focusStayed(section?.querySelector(`[data-key="${clientKey}"]`))) return;
      const target = next === null ? null : section?.querySelector<HTMLElement>(`[data-key="${next}"] [data-testid="todo-task-actions"]`);
      (target ?? inputRef.current)?.focus();
    } finally {
      release();
    }
  };

  const movable = view.open.flatMap((r) => (r.taskId === null ? [] : [r.taskId]));
  /** Lên, xuống, chuyển của một dòng; chỉ việc chưa xong đã lưu mới có. */
  const arrangeOf = (task: TaskRowView, menu: boolean): RowArrange | null => {
    const { taskId, title, clientKey } = task;
    const targets = task.state === "open" && taskId !== null ? arrangeTargets(movable, taskId) : null;
    if (targets === null || taskId === null) return null;
    const step = (to: { readonly beforeId: number | null }, index: number): void => {
      // Dòng vừa đổi chỗ phải còn trong tầm nhìn của vùng cuộn.
      revealRows.current = { first: clientKey, last: clientKey };
      // Việc đã bị xoá ở nơi khác thì dòng mất: đưa focus đi như lúc xoá.
      void leaveRow(clientKey, () => reorderTask({ taskId, stickyId: sticky.id, beforeId: to.beforeId }, todoCopy.position(title, index + 1, targets.count)));
    };
    const { up, down, index } = targets;
    // Không chuyển một việc vào nhánh của chính nó (157). Danh sách đích chỉ cần khi menu đang mở.
    const branch = menu ? branchOfTask(childOf, taskId) : null;
    const first = topTarget(movable, taskId);
    return {
      busy: arranging,
      top: first === null ? null : () => step(first, 0),
      up: up === null ? null : () => step(up, index - 1),
      down: down === null ? null : () => step(down, index + 1),
      targets: branch === null ? [] : others.filter((s) => !branch.stickyIds.has(s.id)),
      move: (target) => void leaveRow(clientKey, () => moveTask({ taskId, stickyId: target.id, title, stickyName: target.name })),
    };
  };

  const todayOf = ({ taskId, title, state }: TaskRowView): RowToday | null => {
    if (taskId === null) return null;
    const found = taskTodayOf(today, taskId, state === "done");
    if (found === null) return null;
    const { chosen, rank, position } = found;
    return {
      busy: arranging,
      chosen,
      rank,
      toggle: () => void chooseForToday({ day: today.day, taskId, chosen: !chosen }, chosen ? "" : todoCopy.addedToToday(title, position, position)),
    };
  };

  const planOf = ({ taskId, title, state }: TaskRowView): RowPlan | null => {
    if (taskId === null) return null;
    const found = taskPlanOf(plan, today, taskId, state === "done");
    if (found === null) return null;
    const { chosen, position } = found;
    const day = dayLabel(plan.day);
    return {
      busy: arranging,
      chosen,
      day,
      toggle: () => void chooseForToday({ day: plan.day, taskId, chosen: !chosen }, chosen ? "" : todoCopy.addedToPlan(title, day, position, position)),
    };
  };

  const stickyArrange = (): Pick<RowArrange, "busy" | "top" | "up" | "down"> => {
    const targets = arrangeTargets(order, sticky.id);
    const step = (to: { readonly beforeId: number | null }, index: number) => (): void =>
      void reorderSticky({ stickyId: sticky.id, beforeId: to.beforeId }, todoCopy.position(sticky.name, index + 1, order.length));
    const first = topTarget(order, sticky.id);
    const top = first === null ? null : step(first, 0);
    return {
      busy: arranging,
      top:
        top === null
          ? null
          : () => {
              // "Lên đầu" đóng menu trước khi gửi lệnh, focus ở ⋯ của sticky.
              moreRef.current?.focus();
              closeMenu(menuKey);
              top();
            },
      up: targets === null || targets.up === null ? null : step(targets.up, targets.index - 1),
      down: targets === null || targets.down === null ? null : step(targets.down, targets.index + 1),
    };
  };

  const removeSticky = async (): Promise<void> => {
    if (view.waitingCount > 0) return;
    const section = sectionRef.current;
    const branch = branchOfSticky(childOf, sticky);
    // Sticky con: về dòng việc gốc (trang lo, vì dòng đó có thể đổi sau lần xoá). Sticky chủ đề: sang sticky kế (không thì trước) không đi cùng lần xoá.
    let target: HTMLElement | null | undefined;
    if (from === null) {
      const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="todo-sticky"]'));
      const at = section === null ? -1 : cards.indexOf(section);
      const stays = (card: HTMLElement): boolean => !branch.stickyIds.has(Number(card.dataset.stickyId));
      const neighbour = cards.slice(at + 1).find(stays) ?? cards.slice(0, Math.max(at, 0)).reverse().find(stays);
      target = neighbour?.querySelector<HTMLElement>('[data-testid="todo-sticky-actions"]');
    }
    if (!(await deleteSticky({ stickyId: sticky.id, name: sticky.name, openCount: view.openCount, branch, inChild: from !== null }))) return;
    // Nếu không đóng, "Hoàn tác" trả sticky về với menu vẫn mở.
    closeMenu(menuKey);
    if (!focusStayed(section)) return;
    if (from === null) target?.focus();
    else onReturnToRoot(from);
  };

  const markOf = ({ taskId, title, state, clientKey }: TaskRowView): RowMark | null => {
    if (taskId === null || state !== "open") return null;
    return {
      busy: arranging,
      toggleImportant: () => {
        // Dòng cuối của sticky phải cuộn: chữ vừa hiện phải còn trong tầm nhìn.
        revealRows.current = { first: clientKey, last: clientKey };
        // Việc đã bị xoá ở nơi khác thì dòng mất lúc menu mở: `onVanished` lo focus.
        void chooseImportant({ taskId, important: !signals.get(taskId)?.important }, title);
      },
    };
  };

  const setRowEditing = (task: TaskRowView, edit: RowEdit | null, gone = false): void => {
    const open = edit !== null;
    // Ô hạn làm dòng cao lên: cuộn cho cả ô và "Lưu" vào tầm nhìn.
    if (edit === "due") revealRows.current = { first: task.clientKey, last: task.clientKey };
    setEditing((current) => {
      const next = new Map(current);
      if (edit !== null) next.set(task.clientKey, { ...task, edit });
      else next.delete(task.clientKey);
      return next;
    });
    if (open) return;
    // Đóng ô của dòng chỉ còn hiện vì đang sửa: dòng biến mất theo, focus về ô ghi nhanh thay vì rơi về đầu trang.
    const stays = view.open.some((r) => r.clientKey === task.clientKey) || doneSection(view, doneExpanded, new Set(shownRoots), allRoots).rows.some((r) => r.clientKey === task.clientKey);
    // `gone`: `view` của lần gọi này có thể cũ hơn câu trả lời "không còn việc đó".
    if ((gone || !stays) && focusStayed(sectionRef.current?.querySelector(`[data-key="${task.clientKey}"]`))) inputRef.current?.focus({ preventScroll: true });
  };

  const childLink = ({ taskId }: TaskRowView): RowChild | null => {
    const child = taskId === null ? undefined : childOf.get(taskId);
    if (taskId === null || child === undefined) return null;
    const hidden = !order.includes(child.id);
    const go = hidden ? (): void => whyHidden({ taskId, stickyId: sticky.id, title: child.name }) : (): void => goToSticky(child.id);
    return { name: child.name, ...progressOf(child), hidden, go };
  };

  /** "Mở sticky con" (157): chỉ việc chưa xong, đã lưu, chưa có sticky con. */
  const openerOf = ({ taskId, title, state, clientKey }: TaskRowView): RowOpener | null => {
    if (taskId === null || state !== "open" || childOf.has(taskId)) return null;
    return {
      busy: arranging,
      // Việc đã bị xoá ở nơi khác thì dòng mất: đưa focus đi như lúc xoá.
      open: () =>
        void leaveRow(clientKey, async () => {
          const opened = await openChild(taskId, title, childSpot());
          if (opened === "gone") return true;
          if (opened === null) return false;
          // Đã sang gõ chỗ khác trong lúc chờ thì không kéo con trỏ tới sticky con.
          const stayed = focusStayed(sectionRef.current?.querySelector(`[data-key="${clientKey}"]`));
          closeMenu(menuKeys.task(sticky.id, clientKey));
          if (stayed) onChildOpened(opened);
          return false;
        }),
    };
  };

  const shown = new Set([...view.open, ...view.done].map((r) => r.clientKey));
  const reasonId = `todo-sticky-delete-reason-${sticky.id}`;
  const row = (task: StickyView["open"][number]) => {
    const key = menuKeys.task(sticky.id, task.clientKey);
    return (
      <TaskRow
        key={task.clientKey}
        task={task}
        menuOpen={openMenu === key}
        onMenu={(open) => (open ? onMenu(key) : closeMenu(key))}
        onVanished={(rowHeld) => {
          closeMenu(key);
          if (!leavingRows.has(task.clientKey)) refocusAfterVanish(rowHeld, inputRef.current);
        }}
        onDelete={(taskId, title, clientKey) => void leaveRow(clientKey, () => deleteTask({ taskId, title, branch: branchOfTask(childOf, taskId), inChild: from !== null }))}
        arrange={arrangeOf(task, openMenu === key)}
        today={todayOf(task)}
        plan={planOf(task)}
        child={childLink(task)}
        opener={openerOf(task)}
        signal={task.taskId === null ? null : (signals.get(task.taskId) ?? null)}
        day={today.day}
        mark={markOf(task)}
        editing={editing.get(task.clientKey)?.edit ?? null}
        onEditing={(edit, gone) => setRowEditing(task, edit, gone)}
        missing={!shown.has(task.clientKey)}
        onToggle={onToggle}
        onRetry={retry}
        onDiscard={discard}
      />
    );
  };
  const rows = [
    ...held.open.map(row),
    ...(view.doneCount > 0
      ? [
          <li key="done-heading" className={`${styles.doneHeading} t-label`} data-done-heading>
            <span>{todoCopy.doneHeading(view.doneCount)}</span>
            {done.canToggle ? (
              <Button variant="ghost" data-testid="todo-done-toggle" aria-expanded={doneExpanded} onClick={() => setDoneExpanded((open) => !open)}>
                {doneExpanded ? todoCopy.collapseDone : todoCopy.showMoreDone}
              </Button>
            ) : null}
          </li>,
        ]
      : []),
    ...done.rows.map(row),
    ...(done.older > 0
      ? [
          <li key="done-older" className={`${styles.older} t-meta`} data-testid="todo-done-older">
            {todoCopy.olderDone(done.older)}
          </li>,
        ]
      : []),
  ];

  return (
    <section ref={sectionRef} className={styles.sticky} data-testid="todo-sticky" data-sticky-id={sticky.id} data-color={editColor ?? sticky.color} data-parent-task={from?.taskId} style={place} data-dragging={dragging ? "" : undefined} onBlur={releaseOnBlur}>
      {editColor !== null ? (
        <StickyEditForm sticky={sticky} others={others.filter((s) => s.from === null)} color={editColor} onColor={setEditColor} onClose={stopEdit} />
      ) : (
        <div className={styles.head}>
          <header className={styles.bar}>
            {from === null ? null : (
              <button
                type="button"
                className={`${styles.parent} t-meta`}
                data-testid="todo-sticky-parent"
                title={todoCopy.fromParent(from.stickyName)}
                onClick={() => goToParentRow(from)}
              >
                <IconTurn to="parent" />
                <span>{todoCopy.fromParent(from.stickyName)}</span>
              </button>
            )}
            <h2 className={`${styles.name} t-title-section`}>
              {from === null ? (
                sticky.name
              ) : (
                <span className={styles.clamp} title={sticky.name}>
                  {sticky.name}
                </span>
              )}
            </h2>
            <div className={`${styles.side} t-label`} data-reserve={todoCopy.unsavedCount(99)}>
              {view.unsavedCount > 0 ? (
                <span className={`${styles.unsaved} t-label`} data-testid="todo-sticky-unsaved-count" role="status">
                  <IconWarn size={12} />
                  {todoCopy.unsavedCount(view.unsavedCount)}
                </span>
              ) : null}
              <span className={`${styles.count} t-meta`} data-testid="todo-sticky-open-count">
                {todoCopy.openCount(view.openCount)}
              </span>
            </div>
            <MoreButton
              buttonRef={moreRef}
              size="bar"
              testId="todo-sticky-actions"
              label={todoCopy.stickyActions(sticky.name)}
              expanded={menuOpen}
              onToggle={() => onMenu(menuOpen ? null : menuKey)}
            />
          </header>
          {menuOpen ? (
            <ActionRow label={todoCopy.stickyActions(sticky.name)} testId="todo-sticky-action-row" anchor={moreRef} onClose={() => closeMenu(menuKey)} onVanished={() => closeMenu(menuKey)}>
              {from === null ? (
                <MenuItem
                  testId="todo-sticky-edit"
                  icon={<IconPencil />}
                  label={todoCopy.editSticky}
                  act={() => {
                    onMenu(null);
                    setEditColor(sticky.color);
                    onStickyEditing(sticky.id, true);
                  }}
                />
              ) : null}
              {free === null ? <StickyOrderItems arrange={stickyArrange()} /> : <MoveButtons move={free.move} />}
              <MenuSeparator />
              <MenuItem
                testId="todo-sticky-delete"
                icon={<IconTrash />}
                label={todoCopy.deleteSticky}
                describedBy={view.waitingCount > 0 ? reasonId : undefined}
                act={view.waitingCount > 0 ? null : () => void removeSticky()}
              />
              {view.waitingCount > 0 ? (
                <p className={`${menuStyles.reason} t-meta`} id={reasonId} data-testid="todo-sticky-delete-reason">
                  {todoCopy.deleteBlocked(view.waitingCount)}
                </p>
              ) : null}
            </ActionRow>
          ) : null}
        </div>
      )}
      <div className={styles.add} onKeyDown={cancelOnEscape}>
        <input
          ref={inputRef}
          className={`${styles.input} t-body`}
          type="text"
          autoComplete="off"
          enterKeyHint="done"
          data-testid="todo-quick-add"
          aria-label={todoCopy.quickAddLabel(sticky.name)}
          placeholder={todoCopy.quickAddPlaceholder}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
            setPasteFailure(null);
          }}
          onPaste={(event) => {
            const lines = splitPaste(event.clipboardData.getData("text/plain"));
            setPasteFailure(null);
            if (lines === null) return;
            // Nhiều dòng: chữ đang gõ giữ nguyên, hỏi trước khi ghi.
            event.preventDefault();
            setError(null);
            const titles = checkedPaste(lines);
            if (titles !== null) setPaste({ lines, titles });
          }}
          onKeyDown={(event) => {
            const { key, keyCode, repeat } = event.nativeEvent;
            if (enterAction({ key, keyCode, repeat, isComposing: event.nativeEvent.isComposing }) === "submit") submit(event.currentTarget.value);
          }}
        />
        {error !== null ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-quick-add-error">
            {error}
          </p>
        ) : null}
        {pasteFailure !== null ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-paste-error">
            {pasteFailure}
          </p>
        ) : null}
        {paste !== null ? <PasteBox titles={paste.titles} onAdd={confirmPaste} onCancel={cancelPaste} /> : null}
        {retryable.length >= 2 ? (
          <div className={styles.retryAll}>
            <Button
              data-testid="todo-retry-all"
              onClick={() => {
                onRetryAll(retryable);
                inputRef.current?.focus({ preventScroll: true });
              }}
            >
              {todoCopy.retryAll}
            </Button>
          </div>
        ) : null}
        {tickError !== null ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-tick-error">
            {todoCopy.tickFailed(tickError)}
          </p>
        ) : null}
      </div>
      <div ref={scrollerRef} className={styles.scroller} onScroll={onScroll} data-more={strip.more || undefined}>
        <div ref={contentRef}>
          {held.open.length + view.doneCount + done.rows.length === 0 ? (
            <p className={`${styles.muted} t-meta`} data-testid="todo-sticky-empty">
              {todoCopy.noTasks}
            </p>
          ) : (
            // Một danh sách cho cả hai phần: tick chỉ đổi chỗ phần tử (không dựng lại) nên focus ở lại ô tick.
            <ul className={styles.list}>{rows}</ul>
          )}
        </div>
      </div>
      <BottomStrip strip={strip} doneCount={view.doneCount} onDone={jumpToDone} onMore={scrollBelow} />
      {footer === null ? null : <ChildFooter state={footer} />}
    </section>
  );
}
