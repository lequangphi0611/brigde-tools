import { useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { refocusAfterVanish } from "./ActionRow.tsx";
import { arrangeTargets, menuKeys, topTarget } from "./board-logic.ts";
import { chooseForToday, placeTodayItem } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import type { TaskSignal } from "./signal-logic.ts";
import type { TickError } from "./tick-sender.ts";
import { focusStayed } from "./focus.ts";
import { dayLabel, focusAfterRechoose, type TodayRowView, type TodayView } from "./today-logic.ts";
import { TodayItemRow, type TodayOrder } from "./TodayItemRow.tsx";
import { TodayPrevious } from "./TodayPrevious.tsx";
import styles from "./TodayStrip.module.css";

interface TodayStripProps {
  readonly view: TodayView;
  /** Cờ và hạn theo id việc (150a), cùng nguồn với sticky. */
  readonly signals: ReadonlyMap<number, TaskSignal>;
  /** Khoá của menu đang mở trên cả trang (`menuKeys`). */
  readonly openMenu: string | null;
  readonly onMenu: Dispatch<SetStateAction<string | null>>;
  /** Đang gửi một lệnh sắp xếp, chuyển hay Hôm nay: các nút báo bận. */
  readonly busy: boolean;
  /** Lỗi tick theo sticky (cùng nguồn với câu lỗi trong sticky). */
  readonly tickErrors: ReadonlyMap<number, TickError>;
  readonly onToggle: (taskId: number, stickyId: number, title: string, done: boolean) => void;
  /** Đứng ở hàng tiêu đề, sau ngày: nút "Gợi ý (n)" (151a). */
  readonly headExtra?: ReactNode;
}

/** Dải "Hôm nay" (147): các việc đã chọn cho hôm nay, đứng trên lưới sticky. */
export function TodayStrip({ view, signals, openMenu, onMenu, busy, tickErrors, onToggle, headExtra }: TodayStripProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Ngày mà người dùng đã mở danh sách hôm trước bị gập; sang ngày mới thì gập lại. */
  const [previousOpenedOn, setPreviousOpenedOn] = useState<string | null>(null);
  const previousOpened = previousOpenedOn === view.day;
  const openIds = view.items.filter((r) => !r.done).map((r) => r.taskId);
  const failed = new Set([...tickErrors.values()].map((e) => e.taskId));

  /** Mục rời dải: focus sang ⋯ của mục kế, không còn thì mục trên, dải trống thì tiêu đề. */
  const remove = ({ taskId }: TodayRowView): void => {
    const at = view.items.findIndex((r) => r.taskId === taskId);
    const next = view.items[at + 1] ?? view.items[at - 1];
    const target = next === undefined ? headingRef.current : sectionRef.current?.querySelector<HTMLElement>(`[data-task="${next.taskId}"] [data-testid="todo-today-actions"]`);
    target?.focus();
    onMenu(null);
    void chooseForToday({ day: view.day, taskId, chosen: false });
  };

  /** ⋯ của mục vừa chọn lại chỉ có sau lần vẽ kế tiếp. */
  const focusItem = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (focusItem.current === null) return;
    const target = sectionRef.current?.querySelector<HTMLElement>(`[data-testid="todo-today-item"][data-task="${focusItem.current}"] [data-testid="todo-today-actions"]`);
    if (!target) return;
    focusItem.current = null;
    target.focus();
  });

  const rechooseButton = (taskId: number): HTMLElement | null | undefined =>
    sectionRef.current?.querySelector<HTMLElement>(`[data-testid="todo-today-previous-item"][data-task="${taskId}"] button`);

  const rechoose = ({ taskId, title }: TodayRowView): void => {
    const next = focusAfterRechoose(view, taskId, previousOpened);
    if (next.kind === "item") focusItem.current = next.taskId;
    else rechooseButton(next.taskId)?.focus();
    const position = openIds.length + 1;
    void chooseForToday({ day: view.day, taskId, chosen: true }, todoCopy.addedToToday(title, position, position)).then((saved) => {
      if (saved) return;
      // Lệnh lỗi: mục vừa vào dải bị gỡ kéo theo focus, trả focus về nút vừa bấm sau khi danh sách hiện lại.
      focusItem.current = null;
      requestAnimationFrame(() => {
        if (focusStayed(null)) rechooseButton(taskId)?.focus();
      });
    });
  };

  /** "Lên", "Xuống": mốc là việc chưa xong kề bên, mục đã xong xen giữa không tính. */
  const orderOf = ({ taskId, title }: TodayRowView): TodayOrder | null => {
    const targets = arrangeTargets(openIds, taskId);
    if (targets === null) return null;
    const step = (to: { readonly beforeId: number | null }, index: number) => (): void =>
      void placeTodayItem({ day: view.day, taskId, beforeId: to.beforeId }, todoCopy.position(title, index + 1, targets.count));
    const first = topTarget(openIds, taskId);
    return {
      top: first === null ? null : step(first, 0),
      up: targets.up === null ? null : step(targets.up, targets.index - 1),
      down: targets.down === null ? null : step(targets.down, targets.index + 1),
    };
  };

  return (
    <section ref={sectionRef} className={styles.today} data-testid="todo-today" aria-labelledby="todo-today-title">
      <div className={styles.main}>
        <div className={styles.head}>
          <h2 ref={headingRef} className={`${styles.heading} t-title-section`} id="todo-today-title" tabIndex={-1}>
            {todoCopy.todayTitle}
          </h2>
          <span className={`${styles.date} t-meta`} data-testid="todo-today-date">
            {dayLabel(view.day)}
          </span>
          {headExtra}
          {view.reminder === null ? null : (
            <span className="t-meta" data-testid="todo-today-reminder">
              {todoCopy.todayReminder(view.reminder)}
            </span>
          )}
        </div>
        {view.items.length === 0 ? (
          <p className={`${styles.empty} t-body`} data-testid="todo-today-empty">
            {todoCopy.todayEmpty}
          </p>
        ) : (
          // Một danh sách cho cả việc chưa xong và đã xong: tick chỉ đổi chỗ phần tử nên focus ở lại ô tick.
          <ul className={styles.list}>
            {view.items.map((row) => {
              const key = menuKeys.today(view.day, row.taskId);
              return (
                <TodayItemRow
                  key={row.taskId}
                  item={row}
                  signal={row.done ? null : (signals.get(row.taskId) ?? null)}
                  day={view.day}
                  menuOpen={openMenu === key}
                  onMenu={(open) => onMenu((current) => (open ? key : current === key ? null : current))}
                  onVanished={(held) => {
                    onMenu((current) => (current === key ? null : current));
                    refocusAfterVanish(held, headingRef.current);
                  }}
                  busy={busy}
                  order={orderOf(row)}
                  onRemove={() => remove(row)}
                  tickFailed={failed.has(row.taskId)}
                  onToggle={(done) => onToggle(row.taskId, row.stickyId, row.title, done)}
                />
              );
            })}
          </ul>
        )}
      </div>
      {view.previous === null ? null : (
        <TodayPrevious
          today={view.day}
          previous={view.previous}
          opened={previousOpened}
          onToggle={() => setPreviousOpenedOn(previousOpened ? null : view.day)}
          busy={busy}
          onRechoose={rechoose}
        />
      )}
    </section>
  );
}
