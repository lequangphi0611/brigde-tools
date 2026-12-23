import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { ActionRow } from "./ActionRow.tsx";
import type { StickyDto } from "./api.ts";
import { checkTaskTitle, MAX_OPEN_TASKS, menuKeys, type StickyView } from "./board-logic.ts";
import { newClientKey } from "./client-key.ts";
import { todoCopy } from "./copy.ts";
import { MoreButton } from "./MoreButton.tsx";
import { enterAction, isCancelKey } from "./quick-add-keys.ts";
import styles from "./StickyCard.module.css";
import { StickyEditForm } from "./StickyEditForm.tsx";
import { TaskRow } from "./TaskRow.tsx";

interface StickyCardProps {
  readonly sticky: StickyDto;
  readonly others: readonly StickyDto[];
  /** Khoá của hàng nút đang mở trên cả bảng (`menuKeys`). */
  readonly openMenu: string | null;
  readonly onMenu: (key: string | null) => void;
  readonly view: StickyView;
  /** Tên việc của lần tick lỗi gần nhất trong sticky này. */
  readonly tickError: string | null;
  readonly focusQuickAdd: boolean;
  readonly onQuickAddFocused: () => void;
  readonly onAdd: (clientKey: string, title: string) => void;
  readonly onToggle: (taskId: number, title: string, done: boolean) => void;
  readonly onRetry: (clientKey: string) => void;
  readonly onDiscard: (clientKey: string) => void;
}

/** Một sticky: dải tên, ô ghi nhanh đứng yên, rồi vùng cuộn (việc chưa xong, rồi "Đã xong"). */
export function StickyCard({ sticky, others, openMenu, onMenu, view, tickError, focusQuickAdd, onQuickAddFocused, onAdd, onToggle, onRetry, onDiscard }: StickyCardProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Màu đang chọn trong form sửa; `null` = không sửa. */
  const [editColor, setEditColor] = useState<number | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const focusMore = useRef(false);
  const sectionRef = useRef<HTMLElement>(null);
  const menuKey = menuKeys.sticky(sticky.id);
  const menuOpen = openMenu === menuKey;

  useEffect(() => {
    if (editColor !== null || !focusMore.current) return;
    focusMore.current = false;
    moreRef.current?.focus();
  }, [editColor]);

  const stopEdit = (): void => {
    const active = document.activeElement;
    focusMore.current = active === document.body || sectionRef.current?.contains(active) === true;
    setEditColor(null);
  };
  const scrollerRef = useRef<HTMLDivElement>(null);
  /** Dòng vừa ghi, cần cuộn tới trong vùng cuộn của sticky (không cuộn trang). */
  const revealKey = useRef<string | null>(null);

  useEffect(() => {
    if (!focusQuickAdd) return;
    inputRef.current?.focus();
    onQuickAddFocused();
  }, [focusQuickAdd, onQuickAddFocused]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const row = revealKey.current === null ? null : scroller?.querySelector(`[data-key="${revealKey.current}"]`);
    if (!scroller || !row) return;
    revealKey.current = null;
    const box = scroller.getBoundingClientRect();
    const target = row.getBoundingClientRect();
    if (target.bottom > box.bottom) scroller.scrollTop += target.bottom - box.bottom;
    else if (target.top < box.top) scroller.scrollTop -= box.top - target.top;
  });

  const submit = (raw: string): void => {
    const title = checkTaskTitle(raw);
    if (title.kind === "empty") return;
    if (title.kind === "too_long") return setError(todoCopy.titleTooLong(title.length));
    if (view.openCount >= MAX_OPEN_TASKS) return setError(todoCopy.taskLimit);
    const clientKey = newClientKey();
    revealKey.current = clientKey;
    setError(null);
    setText("");
    onAdd(clientKey, title.text);
  };

  /** "Thử lại" / "Bỏ" làm nút biến mất: đưa focus về ô ghi nhanh, không để rơi về đầu trang. */
  const thenFocusQuickAdd = (act: (clientKey: string) => void) => (clientKey: string) => {
    act(clientKey);
    inputRef.current?.focus({ preventScroll: true });
  };
  const retry = thenFocusQuickAdd(onRetry);
  const discard = thenFocusQuickAdd(onDiscard);
  const row = (task: StickyView["open"][number]) => {
    const key = menuKeys.task(task.clientKey);
    return (
      <TaskRow
        key={task.clientKey}
        task={task}
        menuOpen={openMenu === key}
        onMenu={(open) => onMenu(open ? key : null)}
        onToggle={onToggle}
        onRetry={retry}
        onDiscard={discard}
      />
    );
  };
  const rows = [
    ...view.open.map(row),
    ...(view.done.length > 0
      ? [
          <li key="done-heading" className={`${styles.doneHeading} t-label`}>
            {todoCopy.doneHeading(view.done.length)}
          </li>,
        ]
      : []),
    ...view.done.map(row),
  ];

  return (
    <section ref={sectionRef} className={styles.sticky} data-testid="todo-sticky" data-sticky-id={sticky.id} data-color={editColor ?? sticky.color}>
      {editColor !== null ? (
        <StickyEditForm sticky={sticky} others={others} color={editColor} onColor={setEditColor} onClose={stopEdit} />
      ) : (
        <div
          className={styles.head}
          onKeyDown={(event) => {
            const { key, keyCode, repeat, isComposing } = event.nativeEvent;
            if (!menuOpen || !isCancelKey({ key, keyCode, repeat, isComposing })) return;
            onMenu(null);
            moreRef.current?.focus();
          }}
        >
          <header className={styles.bar}>
            <h2 className={`${styles.name} t-title-section`}>{sticky.name}</h2>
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
            <div className={styles.menu}>
              <ActionRow label={todoCopy.stickyActions(sticky.name)} testId="todo-sticky-action-row">
                <Button
                  data-testid="todo-sticky-edit"
                  onClick={() => {
                    onMenu(null);
                    setEditColor(sticky.color);
                  }}
                >
                  {todoCopy.editSticky}
                </Button>
              </ActionRow>
            </div>
          ) : null}
        </div>
      )}
      <div className={styles.add}>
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
        {tickError !== null ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-tick-error">
            {todoCopy.tickFailed(tickError)}
          </p>
        ) : null}
      </div>
      <div ref={scrollerRef} className={styles.scroller}>
        {view.open.length + view.done.length === 0 ? (
          <p className={`${styles.muted} t-meta`} data-testid="todo-sticky-empty">
            {todoCopy.noTasks}
          </p>
        ) : (
          // Một danh sách cho cả hai phần: tick chỉ đổi chỗ phần tử (không dựng lại) nên focus ở lại ô tick.
          <ul className={styles.list}>{rows}</ul>
        )}
      </div>
    </section>
  );
}
