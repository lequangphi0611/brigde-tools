import { useLayoutEffect, useRef } from "react";
import { childFailed, reopenedRoots, staleTickErrors, topmostHidden } from "./board-changes.ts";
import { cutName, NOTICE_NAME_MAX } from "./board-logic.ts";
import { dockStore, tickQueue } from "./board-stores.ts";
import { doneTaskIds, type BoardTree } from "./board-tree.ts";
import { todoCopy } from "./copy.ts";
import { hideLock } from "./hide-lock.ts";
import type { TickState } from "./tick-sender.ts";
import { useNewlyHidden } from "./use-newly-hidden.ts";

/**
 * Hai câu báo của 158 ở khay ("vừa ẩn", "tự mở lại"), suy từ chênh lệch giữa hai lần bảng đổi. `tree` là cây của bảng trong cache (`null` = chưa
 * đọc được), `visible` là id các sticky đang hiện. Lần đầu không có gì để so nên không báo.
 */
export function useBoardNotices(tree: BoardTree | null, visible: readonly number[], errors: TickState["errors"]): void {
  useNewlyHidden(visible, tree ?? { stickies: [] }, (hidden) => {
    hideLock.start();
    const top = tree === null ? undefined : topmostHidden(hidden, tree);
    if (top === undefined || top.from === null) return;
    const { taskId, stickyId } = top.from;
    // Câu "Hiện lại" đang hiện lỗi cũng là câu lỗi: không thay.
    if (childFailed(dockStore.snapshot().notice, errors)) return;
    dockStore.hidden({ taskId, stickyId, title: top.name }, todoCopy.childHidden(cutName(top.name, NOTICE_NAME_MAX)));
  });

  const doneBefore = useRef<ReadonlySet<number> | null>(null);
  useLayoutEffect(() => {
    if (tree === null) return;
    const done = doneTaskIds(tree);
    const before = doneBefore.current;
    doneBefore.current = done;
    for (const taskId of staleTickErrors(errors.values(), tree)) tickQueue.forget(taskId);

    const { notice } = dockStore.snapshot();
    if (notice?.kind === "child" && !done.has(notice.root.taskId)) dockStore.dropChild();
    const reopened = before === null ? null : reopenedRoots(before, tree);
    if (reopened === null) return;
    // Câu "Hiện lại" đang hiện lỗi cũng là câu lỗi: không thay.
    if (childFailed(dockStore.snapshot().notice, errors)) return;
    dockStore.reopened(todoCopy.reopened(cutName(reopened.title, NOTICE_NAME_MAX), reopened.others), reopened.title);
  });
}
