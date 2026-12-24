import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPlus } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { BoardDto } from "./api.ts";
import { MAX_STICKIES, orphanTasks, stickyView, withPlacedSticky, withPlacedTask } from "./board-logic.ts";
import { boardTree, closedStickies, doneTaskIds, heldStickies, holdingBelow, openOf, progressOf, topicsOf, visibleStickies, type StickyOrigin } from "./board-tree.ts";
import { quickAddQueue, type ArrangeCommand } from "./board-stores.ts";
import { finishRoot, tickTask } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { Dock } from "./Dock.tsx";
import { focusRowActions } from "./focus.ts";
import { hideLock } from "./hide-lock.ts";
import { useNewlyHidden } from "./use-newly-hidden.ts";
import { useRestoredFocus } from "./use-restored-focus.ts";
import { useStickyEditWatch } from "./use-sticky-edit-watch.ts";
import { Orphans } from "./Orphans.tsx";
import { StickyCard } from "./StickyCard.tsx";
import { StickyForm } from "./StickyForm.tsx";
import styles from "./TodoBoardPage.module.css";
import { todayView, withPlacedToday, withTodayChoice } from "./today-logic.ts";
import { TodayStrip } from "./TodayStrip.tsx";
import { useBoard } from "./use-board.ts";

/** Bảng như sẽ thấy khi lệnh đang gửi thành công. */
function withCommand(board: BoardDto, command: ArrangeCommand): BoardDto {
  switch (command.kind) {
    case "sticky":
      return withPlacedSticky(board, command);
    case "task":
      return command.move ? board : withPlacedTask(board, command);
    case "today-item":
      return withTodayChoice(board, command);
    case "today-place":
      return withPlacedToday(board, command);
    case "child":
      return board;
  }
}

/** Trang `/todo` (145): các sticky của người đang đăng nhập, ghi nhanh và tick tại chỗ. */
export function TodoBoardPage() {
  const { value, retry, ticks, pending, arrange } = useBoard();
  const [formRequested, setFormRequested] = useState(false);
  const [formFocus, setFormFocus] = useState(0);
  /** Sticky vừa tạo: con trỏ nhảy vào ô ghi nhanh của nó. */
  const [focusSticky, setFocusSticky] = useState<number | null>(null);
  /** Một sticky con vừa bị gỡ lúc đang giữ focus (xoá, ẩn): đưa con trỏ về dòng việc gốc sau khi bảng vẽ lại. */
  const [returnTo, setReturnTo] = useState<StickyOrigin | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  /** Sticky mà thẻ báo là chưa được ẩn (158). */
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set());
  const onKeep = useCallback((stickyId: number, keep: boolean): void => {
    setKept((current) => {
      if (current.has(stickyId) === keep) return current;
      const next = new Set(current);
      if (keep) next.add(stickyId);
      else next.delete(stickyId);
      return next;
    });
  }, []);
  /** Sticky có trong lưới ở lần vẽ trước. */
  const shownRef = useRef<ReadonlySet<number>>(new Set());
  const addRef = useRef<HTMLSpanElement>(null);
  const focusAdd = useRef(false);

  useRestoredFocus(value.state === "ok" ? value.data : null);

  useEffect(() => {
    if (returnTo === null) return;
    setReturnTo(null);
    focusRowActions(returnTo);
  }, [returnTo]);

  const stickies = value.state === "ok" ? value.data.stickies : null;
  const onStickyEditing = useStickyEditWatch(stickies);
  const empty = stickies !== null && stickies.length === 0;
  // Form đã mở ở bảng trống thì giữ mở khi sticky tới từ tab khác, để không mất chữ đang gõ.
  useEffect(() => {
    if (empty) setFormRequested(true);
  }, [empty]);
  const formOpen = stickies !== null && (empty || formRequested);

  useEffect(() => {
    if (!formOpen && focusAdd.current) {
      focusAdd.current = false;
      addRef.current?.querySelector("button")?.focus();
    }
  }, [formOpen]);

  // Lệnh đổi chỗ đang gửi áp lên lúc vẽ, chưa vào cache: lỗi thì bỏ lệnh là về thứ tự cũ. Chuyển sang sticky khác thì chờ server.
  const placing = arrange.pending;
  const shownBoard = value.state !== "ok" ? null : placing === null ? value.data : withCommand(value.data, placing);
  const tree = boardTree(shownBoard ?? { stickies: [] });
  // `tree.stickies` là cây đầy đủ (tiến độ, nhãn Hôm nay, câu đếm khi xoá); `visible` là danh sách đang hiện (lưới, đích chuyển, thứ tự).
  const held = heldStickies(tree, { kept, pending, ticking: ticks.intents, shown: shownRef.current });
  const visible = visibleStickies(tree, held);
  const heldBelow = holdingBelow(tree, held);
  const closed = closedStickies(tree);
  const done = doneTaskIds(tree);
  const today = shownBoard === null ? null : todayView(shownBoard, ticks.intents);
  const order = visible.map((s) => s.id);
  useNewlyHidden(order, tree, hideLock.start);
  useLayoutEffect(() => {
    shownRef.current = new Set(order);
  });
  const rootOf = ({ from }: (typeof visible)[number]) =>
    from === null
      ? null
      : { done: done.has(from.taskId), ticking: ticks.intents.has(from.taskId), failed: [...ticks.errors.values()].some((e) => e.taskId === from.taskId) };
  const finish = (sticky: (typeof visible)[number]): void => {
    const { from } = sticky;
    if (from === null || ticks.intents.has(from.taskId) || hideLock.locked()) return;
    finishRoot({ taskId: from.taskId, stickyId: from.stickyId, title: sticky.name }, openOf(progressOf(sticky)));
  };
  const topics = topicsOf(stickies ?? []);
  const full = topics.length >= MAX_STICKIES;
  const orphans = value.state === "ok" ? orphanTasks(value.data, pending) : [];
  const tick = (taskId: number, stickyId: number, title: string, done: boolean): void => {
    const child = tree.childOf.get(taskId);
    tickTask({ taskId, stickyId, title }, done, openOf(child === undefined ? null : progressOf(child)));
  };
  const state = value.state === "loading" ? "loading" : stickies === null ? "error" : empty ? "empty" : "ready";

  return (
    <PageLayout
      data-testid="todo-page"
      data-state={state}
      topbar={
        <>
          <TopbarTitle>{todoCopy.pageTitle}</TopbarTitle>
          {stickies !== null && !empty ? (
            <TopbarActions>
              {value.state === "ok" && value.refreshError ? (
                <span role="status" data-testid="todo-refresh-error">
                  <StatusBadge tone="neutral">{todoCopy.refreshFailed}</StatusBadge>
                </span>
              ) : null}
              {full ? (
                <span className="t-meta" data-testid="todo-sticky-limit">
                  {todoCopy.stickyLimit}
                </span>
              ) : null}
              <span ref={addRef}>
                <Button
                  data-testid="todo-add-sticky"
                  disabled={full}
                  onClick={() => {
                    setFormRequested(true);
                    setFormFocus((n) => n + 1);
                  }}
                >
                  <IconPlus />
                  {todoCopy.addSticky}
                </Button>
              </span>
            </TopbarActions>
          ) : null}
        </>
      }
    >
      {value.state === "loading" ? (
        <p className={`${styles.muted} t-body`} data-testid="todo-loading" role="status" aria-busy="true">
          {todoCopy.loading}
        </p>
      ) : stickies === null || today === null ? (
        <Notice variant="error" role="alert" title={todoCopy.loadFailedTitle} testId="todo-load-error" actions={<Button data-testid="todo-load-retry" onClick={retry}>{todoCopy.retry}</Button>}>
          <p className="t-body">{todoCopy.loadFailedBody}</p>
        </Notice>
      ) : (
        <>
          <Orphans items={orphans} onDiscard={quickAddQueue.discard} />
          {empty ? (
            <div className={styles.intro} data-testid="todo-intro">
              <h2 className="t-title-section">{todoCopy.introTitle}</h2>
              <p className="t-body">{todoCopy.introBody}</p>
            </div>
          ) : null}
          {empty ? null : (
            <TodayStrip
              view={today}
              openMenu={openMenu}
              onMenu={setOpenMenu}
              busy={placing !== null}
              tickErrors={ticks.errors}
              onToggle={tick}
            />
          )}
          <div className={styles.grid}>
            {visible.map((sticky) => (
              <StickyCard
                key={sticky.id}
                sticky={sticky}
                others={visible.filter((s) => s.id !== sticky.id)}
                closed={closed.has(sticky.id)}
                ticking={sticky.tasks.some((t) => ticks.intents.has(t.id))}
                heldBelow={heldBelow.has(sticky.id)}
                onKeep={onKeep}
                childOf={tree.childOf}
                onChildOpened={setFocusSticky}
                onReturnToRoot={setReturnTo}
                root={rootOf(sticky)}
                onFinishRoot={() => finish(sticky)}
                order={order}
                openMenu={openMenu}
                onMenu={setOpenMenu}
                view={stickyView(sticky, pending, ticks.intents, ticks.recent)}
                today={today}
                arranging={placing !== null}
                tickError={ticks.errors.get(sticky.id)?.title ?? null}
                onStickyEditing={onStickyEditing}
                focusQuickAdd={focusSticky === sticky.id}
                onQuickAddFocused={() => setFocusSticky(null)}
                onAdd={(clientKey, title) => quickAddQueue.add(clientKey, sticky.id, title)}
                onToggle={(taskId, title, done) => tick(taskId, sticky.id, title, done)}
                onRetry={quickAddQueue.retry}
                onRetryAll={quickAddQueue.retryAll}
                onDiscard={quickAddQueue.discard}
              />
            ))}
            {formOpen ? (
              <StickyForm
                stickies={topics}
                focusRequest={formFocus}
                onCreated={(sticky) => {
                  setFormRequested(false);
                  setFocusSticky(sticky.id);
                }}
                {...(empty
                  ? {}
                  : {
                      onCancel: () => {
                        focusAdd.current = true;
                        setFormRequested(false);
                      },
                    })}
              />
            ) : null}
          </div>
          <p className="sr-only" aria-live="polite">
            {arrange.announcement}
          </p>
          <Dock />
        </>
      )}
    </PageLayout>
  );
}
