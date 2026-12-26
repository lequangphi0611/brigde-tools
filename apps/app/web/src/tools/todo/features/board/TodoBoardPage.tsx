import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type SyntheticEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPlus } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { BoardDto, Spot } from "./api.ts";
import { finishFailed, showOutcome, toldElsewhere } from "./board-changes.ts";
import { MAX_STICKIES, menuStickyId, orphanTasks, stickyView, withPlacedSticky, withPlacedTask } from "./board-logic.ts";
import { boardTree, closedStickies, doneTaskIds, heldStickies, holdingBelow, nearestShownOrigin, openOf, progressOf, topicsOf, visibleStickies, type StickyOrigin } from "./board-tree.ts";
import { dockStore, quickAddQueue, type ArrangeCommand } from "./board-stores.ts";
import { arrangeFromGrid, finishRoot, moveSticky, showRoot, switchLayout, tickTask } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { signalMap, withDoing, withImportant } from "./signal-logic.ts";
import { Dock } from "./Dock.tsx";
import type { HiddenRoot } from "./dock-store.ts";
import { focusRowActions, focusStayed } from "./focus.ts";
import { measureSpots } from "./free-board-dom.ts";
import { boardRight, drawnSpots, layoutAction, moveTargets, stackOrder, STICKY_WIDTH, type LayoutAction } from "./free-board.ts";
import { hideLock } from "./hide-lock.ts";
import { useBoardNotices } from "./use-board-notices.ts";
import { useRestoredFocus } from "./use-restored-focus.ts";
import { useStickyEditWatch } from "./use-sticky-edit-watch.ts";
import { Orphans } from "./Orphans.tsx";
import { StickyCard } from "./StickyCard.tsx";
import { StickyForm } from "./StickyForm.tsx";
import styles from "./TodoBoardPage.module.css";
import { planView, todayView, withPlacedToday, withTodayChoice } from "./today-logic.ts";
import { TodayArea } from "./TodayArea.tsx";
import { useBoard } from "./use-board.ts";
import { useBoardWidth } from "./use-board-width.ts";
import { useNarrow } from "./use-narrow.ts";
import { useSpotChoice } from "./use-spot-choice.ts";
import { useStickyDrag } from "./use-sticky-drag.ts";
import { withQueued } from "./spot-logic.ts";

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
    case "important":
      return withImportant(board, command.taskId, command.important);
    case "doing":
      return withDoing(board, command.taskId, command.doing);
    case "child":
      return board;
  }
}

const LAYOUT_LABEL: Record<LayoutAction, string> = { first: todoCopy.layoutFree, saved: todoCopy.layoutSaved, tidy: todoCopy.layoutGrid };

/** Id sticky chứa phần tử của sự kiện; `null` = chỗ trống của bảng hay form tạo. */
const stickyIdOf = (event: SyntheticEvent): number | null => {
  const id = (event.target as Element).closest<HTMLElement>("[data-sticky-id]")?.dataset.stickyId;
  return id === undefined ? null : Number(id);
};

/** Trang `/todo` (145): các sticky của người đang đăng nhập, ghi nhanh và tick tại chỗ. */
export function TodoBoardPage() {
  const { value, retry, ticks, pending, arrange, spots: queued } = useBoard();
  const narrow = useNarrow();
  const boardRef = useRef<HTMLDivElement>(null);
  const { ref: scrollRef, width: boardWidth } = useBoardWidth();
  /** Sticky vừa chạm (nhấn, nhận focus, gõ phím): nằm trên cùng ở bảng tự do, chỉ trong tab này. */
  const [touched, setTouched] = useState<number | null>(null);
  const [formRequested, setFormRequested] = useState(false);
  const [formFocus, setFormFocus] = useState(0);
  /** Sticky vừa tạo: con trỏ nhảy vào ô ghi nhanh của nó. */
  const [focusSticky, setFocusSticky] = useState<number | null>(null);
  /** Một sticky con vừa bị gỡ lúc đang giữ focus (xoá, ẩn): đưa con trỏ về dòng việc gốc sau khi bảng vẽ lại. */
  const [returnTo, setReturnTo] = useState<StickyOrigin | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  /**
   * Sticky mà thẻ báo là chưa được ẩn (158). Thẻ báo lại ở mọi lần vẽ, nên chỉ `setState` khi tập thật sự đổi: cập nhật thừa từ layout effect
   * chen trước cập nhật đang chờ làm React vẽ lại mãi.
   */
  const keptRef = useRef<ReadonlySet<number>>(new Set());
  const [kept, setKept] = useState(keptRef.current);
  const onKeep = useCallback((stickyId: number, keep: boolean): void => {
    if (keptRef.current.has(stickyId) === keep) return;
    const next = new Set(keptRef.current);
    if (keep) next.add(stickyId);
    else next.delete(stickyId);
    keptRef.current = next;
    setKept(next);
  }, []);
  /** Việc gốc đang có câu lỗi cạnh nút "Xong việc gốc". */
  const [footerErrors, setFooterErrors] = useState<ReadonlySet<number>>(new Set());
  const onFinishError = useCallback((taskId: number, shown: boolean): void => {
    setFooterErrors((current) => {
      const next = new Set(current);
      if (shown) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  }, []);
  const { notice } = useSyncExternalStore(dockStore.subscribe, dockStore.snapshot);
  /** Sticky có trong lưới ở lần vẽ trước. */
  const shownRef = useRef<ReadonlySet<number>>(new Set());
  /** Đang chờ sticky con `stickyId` hiện lại sau "Hiện lại" việc `taskId`. */
  const [showing, setShowing] = useState<{ readonly taskId: number; readonly stickyId: number } | null>(null);
  const addRef = useRef<HTMLSpanElement>(null);
  const focusAdd = useRef(false);

  useRestoredFocus(value.state === "ok" ? value.data : null);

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
  // Lệnh dời và đổi kiểu bảng (159) có hàng riêng, áp trước.
  const queuedBoard = value.state !== "ok" ? null : withQueued(value.data, queued.steps);
  const shownBoard = queuedBoard === null || placing === null ? queuedBoard : withCommand(queuedBoard, placing);
  const tree = boardTree(shownBoard ?? { stickies: [] });
  // `tree.stickies` là cây đầy đủ (tiến độ, nhãn Hôm nay, câu đếm khi xoá); `visible` là danh sách đang hiện (lưới, đích chuyển, thứ tự).
  const held = heldStickies(tree, { kept, pending, ticking: ticks.intents, shown: shownRef.current });
  const visible = visibleStickies(tree, held);
  const heldBelow = holdingBelow(tree, held);
  const closed = closedStickies(tree);
  const done = doneTaskIds(tree);
  const today = shownBoard === null ? null : todayView(shownBoard, ticks.intents);
  const plan = shownBoard === null ? null : planView(shownBoard, ticks.intents);
  const signals: ReturnType<typeof signalMap> = shownBoard === null ? new Map() : signalMap(shownBoard);
  const order = visible.map((s) => s.id);
  useBoardNotices(stickies === null ? null : tree, order, ticks.errors);
  const told = toldElsewhere(notice, ticks.errors, footerErrors);
  /** Lần tick lỗi còn phải nói ngay tại việc (ở sticky, ở dải). */
  const tickErrors = new Map([...ticks.errors].filter(([, e]) => !told.has(e.taskId)));
  useEffect(() => {
    if (returnTo === null) return;
    setReturnTo(null);
    focusRowActions(nearestShownOrigin(returnTo, tree, order));
  }, [returnTo]);
  // Sticky ẩn thì menu đang mở trong nó đóng theo, hiện lại không còn mở sẵn.
  const menuSticky = menuStickyId(openMenu);
  const menuHidden = menuSticky !== null && !order.includes(menuSticky) && tree.stickies.some((s) => s.id === menuSticky);
  useLayoutEffect(() => {
    if (menuHidden) setOpenMenu(null);
  }, [menuHidden]);
  useLayoutEffect(() => {
    shownRef.current = new Set(order);
  });
  const rootOf = ({ from }: (typeof visible)[number]) =>
    from === null
      ? null
      : { done: done.has(from.taskId), ticking: ticks.intents.has(from.taskId), failed: finishFailed(ticks.errors, from.taskId) };
  const finish = (sticky: (typeof visible)[number]): void => {
    const { from } = sticky;
    if (from === null || ticks.intents.has(from.taskId) || hideLock.locked()) return;
    finishRoot({ taskId: from.taskId, stickyId: from.stickyId, title: sticky.name }, openOf(progressOf(sticky)));
  };
  /** "Hiện lại" (158): sticky con hiện khi server đã lưu, lúc đó con trỏ vào ô ghi nhanh của nó. */
  const show = ({ taskId, stickyId, title }: HiddenRoot): void => {
    if (hideLock.locked() || ticks.intents.has(taskId)) return;
    const child = tree.childOf.get(taskId);
    if (child !== undefined) setShowing({ taskId, stickyId: child.id });
    showRoot({ taskId, stickyId, title });
  };
  useEffect(() => {
    if (showing === null) return;
    const outcome = showOutcome(showing, { visible: order, intents: ticks.intents, errors: ticks.errors, childOf: tree.childOf });
    if (outcome === "wait") return;
    setShowing(null);
    // Đã sang chỗ khác trong lúc chờ thì không kéo con trỏ.
    if (outcome === "shown" && focusStayed(document.querySelector('[data-testid="todo-dock"]'))) setFocusSticky(showing.stickyId);
  });
  // Màn hẹp luôn là lưới, toạ độ đã lưu không đổi.
  const saved = !narrow && shownBoard?.layout === "free" ? drawnSpots(visible.map((s) => ({ id: s.id, spot: s.spot, child: s.from !== null }))) : null;
  const nameOf = (stickyId: number): string => visible.find((s) => s.id === stickyId)?.name ?? "";
  const { drag, handlers } = useStickyDrag({
    boardRef,
    enabled: !narrow,
    visible: order,
    drawn: saved,
    onMove: (stickyId, spot) => moveSticky(stickyId, nameOf(stickyId), spot),
    onArrange: (spots, stickyId) => {
      // Cách xếp đang giữ (kể cả của sticky đang ẩn) sắp bị thay: nhớ lại cho "Lấy lại cách xếp cũ".
      const old = tree.stickies.flatMap((s) => (s.spot === null ? [] : [{ stickyId: s.id, ...s.spot }]));
      void arrangeFromGrid(spots, old, todoCopy.spotFailed(nameOf(stickyId)));
    },
  });
  // Đang kéo từ lưới thì bảng vẽ tự do ngay, mọi thẻ ở chỗ vừa đo nên không thẻ nào nhảy.
  const free = !narrow && (saved !== null || Boolean(drag?.frozen));
  const drawn = !free
    ? null
    : new Map(drag?.frozen ? drawnSpots(visible.map((s) => ({ id: s.id, spot: drag.frozen?.get(s.id) ?? null, child: s.from !== null }))) : saved);
  if (drag !== null) drawn?.set(drag.stickyId, drag.at);
  const stack = drawn === null ? null : stackOrder(visible.map((s) => ({ id: s.id, y: drawn.get(s.id)!.y })), touched, drag?.stickyId ?? null);
  const placeOf = (stickyId: number): CSSProperties | undefined => {
    const spot = drawn?.get(stickyId);
    return spot === undefined ? undefined : { marginLeft: spot.x, marginTop: spot.y, zIndex: stack?.get(stickyId) };
  };
  /** Mép phải sticky không đi quá, cho nút dời. */
  const maxX = drawn === null ? 0 : boardRight(boardWidth, drawn.values()) - STICKY_WIDTH;
  const freeOf = (stickyId: number) => {
    const spot = drawn?.get(stickyId);
    if (spot === undefined) return null;
    const name = nameOf(stickyId);
    return { spot, move: { targets: moveTargets(spot, maxX), go: (to: Spot) => moveSticky(stickyId, name, to, todoCopy.movedTo(name, to.x, to.y)) } };
  };
  // Kéo đang dở không phải lúc chọn chỗ: chỉ theo bảng đã lưu.
  const { formSpot, openForm, childSpot } = useSpotChoice(boardRef, saved, formOpen);
  /** Chưa có chỗ đã chọn (vừa sang tự do) thì tạm ở chỗ server sẽ cấp, để không nằm lệch khỏi bảng. */
  const formPlace = (): CSSProperties | undefined => {
    if (drawn === null) return undefined;
    const { x, y } = formSpot ?? { x: 0, y: 0 };
    return { marginLeft: x, marginTop: y, zIndex: visible.length + 1 };
  };
  const action = layoutAction(shownBoard?.layout ?? "grid", tree.stickies.map((s) => s.spot));
  const changeLayout = (): void => {
    dockStore.dropReplaced();
    if (action === "tidy") return void switchLayout({ layout: "grid" }, { failed: todoCopy.layoutFailed });
    if (action === "saved") return void switchLayout({ layout: "free" }, { failed: todoCopy.layoutFailed });
    if (boardRef.current === null) return;
    void switchLayout({ layout: "free", spots: measureSpots(boardRef.current) }, { failed: todoCopy.layoutFailed, done: todoCopy.nowFree });
  };
  const touch = (event: SyntheticEvent): void => {
    const stickyId = stickyIdOf(event);
    if (stickyId !== null) setTouched(stickyId);
  };
  const topics = topicsOf(stickies ?? []);
  const full = topics.length >= MAX_STICKIES;
  const orphans = value.state === "ok" ? orphanTasks(value.data, pending) : [];
  const tick = (taskId: number, stickyId: number, title: string, done: boolean): void => {
    const child = tree.childOf.get(taskId);
    tickTask({ taskId, stickyId, title }, done, openOf(child === undefined ? null : progressOf(child)), child !== undefined);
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
              {narrow ? null : (
                <Button data-testid="todo-layout-toggle" onClick={changeLayout}>
                  {LAYOUT_LABEL[action]}
                </Button>
              )}
              <span ref={addRef}>
                <Button
                  data-testid="todo-add-sticky"
                  disabled={full}
                  onClick={() => {
                    openForm();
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
      ) : stickies === null || shownBoard === null || today === null || plan === null ? (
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
            <TodayArea
              board={shownBoard}
              intents={ticks.intents}
              plan={plan}
              view={today}
              signals={signals}
              openMenu={openMenu}
              onMenu={setOpenMenu}
              busy={placing !== null}
              tickErrors={tickErrors}
              onToggle={tick}
            />
          )}
          <div ref={scrollRef} className={free ? styles.freeScroll : undefined} data-testid="todo-board-scroll">
            <div
              ref={boardRef}
              className={free ? styles.free : styles.grid}
              data-testid="todo-board"
              data-layout={free ? "free" : "grid"}
              data-few={visible.length <= 3 || undefined}
              style={drag === null ? undefined : { minWidth: `max(100%, ${drag.keep.width}px)`, minHeight: drag.keep.height }}
              {...handlers}
              onPointerDownCapture={(event) => setTouched(stickyIdOf(event))}
              onFocus={touch}
              onKeyDownCapture={touch}
            >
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
                  onFinishError={onFinishError}
                  order={order}
                  openMenu={openMenu}
                  onMenu={setOpenMenu}
                  view={stickyView(sticky, pending, ticks.intents, ticks.recent)}
                  today={today}
                  plan={plan}
                  signals={signals}
                  arranging={placing !== null}
                  tickError={tickErrors.get(sticky.id)?.title ?? null}
                  onStickyEditing={onStickyEditing}
                  focusQuickAdd={focusSticky === sticky.id}
                  onQuickAddFocused={() => setFocusSticky(null)}
                  onAdd={(clientKey, title) => quickAddQueue.add(clientKey, sticky.id, title)}
                  onToggle={(taskId, title, done) => tick(taskId, sticky.id, title, done)}
                  onRetry={quickAddQueue.retry}
                  onRetryAll={quickAddQueue.retryAll}
                  onDiscard={quickAddQueue.discard}
                  place={placeOf(sticky.id)}
                  free={freeOf(sticky.id)}
                  childSpot={() => childSpot(sticky.id)}
                  dragging={drag?.stickyId === sticky.id}
                />
              ))}
              {formOpen ? (
                <StickyForm
                  stickies={topics}
                  place={formPlace()}
                  spot={formSpot}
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
          </div>
          <p className="sr-only" aria-live="polite">
            {arrange.announcement}
          </p>
          <Dock onShow={show} />
        </>
      )}
    </PageLayout>
  );
}
