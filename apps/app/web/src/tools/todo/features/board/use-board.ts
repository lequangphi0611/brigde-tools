import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import { fetchBoard, todoBoardQueryKey } from "./api.ts";
import { clientKeysOf } from "./board-logic.ts";
import { arrangeStore, bindBoardClient, quickAddQueue, spotQueue, switchOwner, tickQueue } from "./board-stores.ts";
import { openCountSource } from "./count-publisher.ts";

/** Dữ liệu của trang: bảng từ server, hàng chờ ghi nhanh của **người đang đăng nhập**, và các lần tick chưa trả lời. */
export function useBoard() {
  const client = useQueryClient();
  const username = useViewerName();
  const { value, retry } = usePolledQuery(todoBoardQueryKey, fetchBoard);
  const queue = useSyncExternalStore(quickAddQueue.subscribe, quickAddQueue.snapshot);
  const arrange = useSyncExternalStore(arrangeStore.subscribe, arrangeStore.get);
  const ticks = useSyncExternalStore(tickQueue.subscribe, tickQueue.snapshot);

  const spots = useSyncExternalStore(spotQueue.subscribe, spotQueue.snapshot);

  useLayoutEffect(() => {
    bindBoardClient(client);
    if (username !== null) switchOwner(username);
    return openCountSource(client);
  }, [client, username]);

  const board = value.state === "ok" ? value.data : null;
  useEffect(() => {
    if (board !== null) quickAddQueue.reconcile(clientKeysOf(board));
  }, [board]);

  return { value, retry, ticks, arrange, spots, pending: queue.owner === username ? queue.items : [] };
}
