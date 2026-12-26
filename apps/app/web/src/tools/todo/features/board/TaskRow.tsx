import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { ActionRow } from "./ActionRow.tsx";
import { IconCalendar, IconEyeOff, IconFlag, IconPencil, IconSun, IconSunrise, IconTrash, IconTurn, IconWarn } from "../../../../shared/ui/Icons.tsx";
import type { TaskRowView } from "./board-logic.ts";
import { todoCopy, UNSAVED_REASONS } from "./copy.ts";
import { focusStayed } from "./focus.ts";
import { linkParts } from "./link-parts.ts";
import { MoreButton } from "./MoreButton.tsx";
import { DoingMenuItem, MENU_ICON_12, MenuItem, MenuSeparator, MoveControl, OrderItems, type RowArrange, type RowMark, type RowOpener, type RowPlan, type RowToday } from "./TaskArrange.tsx";
import { PlanMenuItem } from "./PlanMenuItem.tsx";
import { TaskDueEditor } from "./TaskDueEditor.tsx";
import { TaskEditor } from "./TaskEditor.tsx";
import { TaskSignals } from "./TaskSignals.tsx";
import { hasSignal, type TaskSignal } from "./signal-logic.ts";
import styles from "./TaskRow.module.css";

/** Ô đang mở trong dòng: sửa tên hoặc nhập hạn, mỗi lúc một ô. */
export type RowEdit = "title" | "due";

/** "Đang lưu" chỉ hiện khi lần lưu lâu hơn mức này, để mạng nhanh không nháy chữ. */
const SAVING_LABEL_DELAY_MS = 400;

/** Sticky con của một việc gốc (157): tiến độ và lối đi xuống. `hidden` (158): sticky con đang ẩn, bấm thì nói vì sao. */
export interface RowChild {
  readonly name: string;
  readonly done: number;
  readonly total: number;
  readonly hidden: boolean;
  readonly go: () => void;
}

interface TaskRowProps {
  readonly task: TaskRowView;
  /** Menu ⋯ của dòng này đang mở (cả bảng mỗi lúc một menu). */
  readonly menuOpen: boolean;
  readonly onMenu: (open: boolean) => void;
  /** Dòng rời sticky lúc menu đang mở (162); `held`: focus đang ở dòng. */
  readonly onVanished: (held: boolean) => void;
  readonly onDelete: (taskId: number, title: string, clientKey: string) => void;
  /** `null`: dòng không sắp xếp, chuyển được (đã xong, chưa lưu). */
  readonly arrange: RowArrange | null;
  /** `null`: không có nút Hôm nay (chưa lưu, hoặc đã xong mà không nằm trong Hôm nay). */
  readonly today: RowToday | null;
  /** `null`: không có nút kế hoạch ngày mai (chưa lưu, đã xong). */
  readonly plan: RowPlan | null;
  /** `null`: việc chưa được mở thành sticky con. */
  readonly child: RowChild | null;
  /** `null`: không có nút "Mở sticky con". */
  readonly opener: RowOpener | null;
  /** Cờ, hạn (150a) và nhãn Đang làm (195) đang có; `null` = không có gì. Việc đã xong thì dòng không hiện. */
  readonly signal: TaskSignal | null;
  /** Ngày hôm nay theo server. */
  readonly day: string;
  /** `null`: không có mục cờ, hạn, Đang làm (đã xong, chưa lưu). */
  readonly mark: RowMark | null;
  /** Ô đang mở của dòng. Giữ ở sticky để dòng đang sửa không bị gập hay gỡ. */
  readonly editing: RowEdit | null;
  readonly onEditing: (editing: RowEdit | null, gone?: boolean) => void;
  /** Bảng không còn trả dòng này: nó chỉ còn hiện vì đang sửa. */
  readonly missing: boolean;
  readonly onToggle: (taskId: number, title: string, done: boolean) => void;
  readonly onRetry: (clientKey: string) => void;
  readonly onDiscard: (clientKey: string) => void;
}

function SavingLabel() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), SAVING_LABEL_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return visible ? <span className={`${styles.saving} t-meta`}>{todoCopy.saving}</span> : null;
}

/** Một dòng việc. Ô tick đổi trạng thái; bấm chữ (hoặc ⋯ rồi "Sửa tên") mở ô sửa. Tên hiện nguyên văn (không markdown), URL http(s) là link. */
export function TaskRow({ task, menuOpen, onMenu, onVanished, onDelete, arrange, today, plan, child, opener, signal, day, mark, editing, onEditing, missing, onToggle, onRetry, onDiscard }: TaskRowProps) {
  const { taskId, title, clientKey, state } = task;
  const titleId = `todo-task-title-${clientKey}`;
  const toggleId = `todo-task-toggle-${clientKey}`;
  const rowRef = useRef<HTMLLIElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  /** Ô sửa vừa đóng: trả focus về ⋯ (nút chỉ có lại sau lần vẽ này). */
  const focusMore = useRef(false);
  /** Còn việc con chưa xong (157): ô tick bị khoá nhưng vẫn nhận focus, bấm thì được nói lý do. */
  const openChildren = state === "open" && child !== null ? child.total - child.done : 0;

  /** Việc đã xong không hiện cờ, hạn, nhãn; đang nhập hạn thì chữ hạn cũ tạm ẩn, cờ và nhãn vẫn hiện. */
  const shown = signal === null || state === "done" ? null : editing === "due" ? { ...signal, due: null } : signal;
  const signals = shown !== null && hasSignal(shown) ? shown : null;

  useEffect(() => {
    if (editing !== null || !focusMore.current) return;
    focusMore.current = false;
    moreRef.current?.focus();
  }, [editing]);

  const startEdit = (edit: RowEdit): void => {
    // Mỗi dòng mỗi lúc một ô: đang nhập hạn thì bấm tên không mở ô sửa tên.
    if (editing !== null) return;
    onMenu(false);
    onEditing(edit);
  };
  /** Chọn xong thì menu đóng trước khi gửi lệnh, focus ở lại ⋯ của chính việc này. */
  const thenClose = (act: () => void): void => {
    moreRef.current?.focus();
    onMenu(false);
    act();
  };
  const stopEdit = (gone: boolean): void => {
    // Đang gõ chỗ khác trong lúc chờ lưu thì không giật focus về.
    focusMore.current = focusStayed(rowRef.current);
    onEditing(null, gone);
  };

  return (
    <li
      ref={rowRef}
      className={`${styles.row} t-body`}
      data-testid="todo-task"
      data-state={state}
      data-key={clientKey}
      data-editing={editing === null ? undefined : editing === "due" ? "due" : "true"}
      data-signals={signals === null ? undefined : true}
      data-menu={menuOpen ? "open" : undefined}
    >
      <span className={styles.hit}>
        {state === "unsaved" ? (
          <span className={styles.warn}>
            <IconWarn />
          </span>
        ) : (
          <input
            type="checkbox"
            className={styles.toggle}
            data-testid="todo-task-toggle"
            id={toggleId}
            aria-label={title}
            checked={state === "done"}
            disabled={taskId === null}
            aria-disabled={openChildren > 0 || undefined}
            title={openChildren > 0 ? todoCopy.tickLocked(title, openChildren) : undefined}
            onChange={(event) => {
              if (taskId !== null) onToggle(taskId, title, event.target.checked);
            }}
          />
        )}
      </span>
      {editing === "title" && taskId !== null ? (
        <TaskEditor taskId={taskId} title={title} describedBy={toggleId} missing={missing} onClose={stopEdit} />
      ) : (
        <span
          className={styles.title}
          id={titleId}
          data-editable={taskId === null || editing !== null ? undefined : "true"}
          onClick={() => {
            // Đang bôi đen để chép thì không mở ô sửa.
            if (taskId !== null && !window.getSelection()?.toString()) startEdit("title");
          }}
        >
          {linkParts(title).map((part, index) =>
            part.link ? (
              // Bấm link chỉ mở link: không lan lên chữ (mở ô sửa). `noreferrer` để địa chỉ nội bộ của app không lộ ra ngoài.
              <a key={index} href={part.text} target="_blank" rel="noopener noreferrer" data-testid="todo-task-link" onClick={(event) => event.stopPropagation()}>
                {part.text}
              </a>
            ) : (
              part.text
            ),
          )}
        </span>
      )}
      {state === "saving" ? <SavingLabel /> : null}
      {signals === null || editing === "title" ? null : <TaskSignals prefix="todo-task" signal={signals} day={day} className={styles.signals} />}
      {editing === "due" && taskId !== null ? <TaskDueEditor taskId={taskId} title={title} due={signal?.due ?? null} day={day} onClose={stopEdit} /> : null}
      {taskId !== null && editing !== "title" ? (
        <span className={styles.more}>
          {/* Dấu kế hoạch (197): đứng trước số Hôm nay để số, tiến độ, ⋯ không dịch chỗ. */}
          {plan?.chosen ? (
            <span className={styles.planMark} data-testid="todo-task-plan-mark" title={todoCopy.planMark(plan.day)}>
              <span className="sr-only">{todoCopy.planMark(plan.day)}</span>
              <IconSunrise />
            </span>
          ) : null}
          {today === null || today.rank === null ? null : (
            <span className={`${styles.rank} t-label`} data-testid="todo-task-today-rank" title={todoCopy.todayMark(today.rank)}>
              <span className="sr-only">{todoCopy.todayMarkPrefix}</span>
              {today.rank}
            </span>
          )}
          {child === null ? null : (
            <button
              type="button"
              className={`${styles.progress} t-label`}
              data-testid="todo-task-progress"
              data-hidden={child.hidden || undefined}
              aria-label={(child.hidden ? todoCopy.hiddenChild : todoCopy.goToChild)(child.name, child.done, child.total)}
              title={child.hidden ? todoCopy.hiddenChild(child.name, child.done, child.total) : undefined}
              onClick={child.go}
            >
              {child.hidden ? <IconEyeOff /> : <IconTurn to="child" />}
              {todoCopy.progress(child.done, child.total)}
            </button>
          )}
          {editing === null ? (
            <MoreButton
              buttonRef={moreRef}
              size="row"
              testId="todo-task-actions"
              label={todoCopy.taskActions(title)}
              expanded={menuOpen}
              onToggle={() => onMenu(!menuOpen)}
            />
          ) : null}
        </span>
      ) : null}
      {menuOpen && taskId !== null && editing === null ? (
        <ActionRow label={todoCopy.taskActions(title)} testId="todo-task-action-row" anchor={moreRef} onClose={() => onMenu(false)} onVanished={onVanished}>
          {today === null ? null : (
            <MenuItem
              testId="todo-task-today"
              icon={<IconSun off={today.chosen} />}
              label={today.chosen ? todoCopy.removeFromToday : todoCopy.addToToday}
              busy={today.busy}
              act={() => thenClose(today.toggle)}
            />
          )}
          {plan === null ? null : <PlanMenuItem testId="todo-task-plan" plan={plan} onChoose={() => thenClose(plan.toggle)} />}
          {mark === null || state !== "open" ? null : (
            <DoingMenuItem testId="todo-task-set-doing" doing={signal?.doing ?? false} busy={mark.busy} act={() => thenClose(mark.toggleDoing)} />
          )}
          {opener === null ? null : <MenuItem testId="todo-task-open-child" icon={<IconTurn to="child" {...MENU_ICON_12} />} label={todoCopy.openChild} busy={opener.busy} act={opener.open} />}
          {mark === null || state !== "open" ? null : (
            <>
              {/* Menu ở lại và đứng yên khi chọn cờ (150a). */}
              <MenuItem
                testId="todo-task-set-important"
                icon={<IconFlag {...MENU_ICON_12} />}
                label={signal?.important ? todoCopy.unmarkImportant : todoCopy.markImportant}
                busy={mark.busy}
                act={mark.toggleImportant}
              />
              <MenuItem testId="todo-task-set-due" icon={<IconCalendar />} label={signal?.due ? todoCopy.changeDue : todoCopy.setDue} act={() => startEdit("due")} />
            </>
          )}
          <MenuItem testId="todo-task-rename" icon={<IconPencil />} label={todoCopy.rename} act={() => startEdit("title")} />
          {arrange === null ? null : (
            <OrderItems prefix="todo-task" busy={arrange.busy} top={arrange.top === null ? null : () => thenClose(arrange.top!)} up={arrange.up} down={arrange.down} />
          )}
          <MenuSeparator />
          <MenuItem testId="todo-task-delete" icon={<IconTrash />} label={todoCopy.delete} act={() => onDelete(taskId, title, clientKey)} />
          {arrange === null || arrange.targets.length === 0 ? null : (
            <>
              <MenuSeparator />
              <MoveControl title={title} arrange={arrange} />
            </>
          )}
        </ActionRow>
      ) : null}
      {state === "unsaved" && task.reason !== null ? (
        <div className={`${styles.problem} t-meta`}>
          <p className={styles.reason}>
            {task.reason === "task_deleted" ? null : <strong>{todoCopy.unsaved}</strong>} <span>{UNSAVED_REASONS[task.reason]}</span>
          </p>
          {task.reason === "task_deleted" ? null : (
            <Button data-testid="todo-task-retry" aria-describedby={titleId} onClick={() => onRetry(clientKey)}>
              {todoCopy.retry}
            </Button>
          )}
          <Button data-testid="todo-task-discard" aria-describedby={titleId} onClick={() => onDiscard(clientKey)}>
            {todoCopy.discard}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
