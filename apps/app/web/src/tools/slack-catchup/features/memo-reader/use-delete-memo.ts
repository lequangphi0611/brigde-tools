import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Memo } from "../../shared/memo.ts";
import { useFocusRequest } from "../../shared/use-focus-request.ts";
import { deleteMemo, memoListQueryKey, memoQueryKey, type DeleteOutcome } from "./api.ts";

export interface DeleteState {
  readonly memo: Memo;
  readonly pending: boolean;
  readonly error: Exclude<DeleteOutcome, "gone"> | null;
}

/** Hộp xoá của danh sách và trang memo. `finish`: memo đã mất (server trả lời, hoặc trang đọc lại thấy 404); chỉ chạy một lần. */
export function useDeleteMemo(username: string | null, onDeleted: (memo: Memo) => void) {
  const client = useQueryClient();
  const [state, setState] = useState<DeleteState | null>(null);
  const current = useRef<Memo | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const mounted = useRef(true);
  const focus = useFocusRequest();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Bỏ memo khỏi mọi chỗ đang giữ nó; lượt đọc đang bay (trả lời trước lúc xoá) bị huỷ để không đè lại. */
  const forget = async (id: number): Promise<void> => {
    const listKey = [...memoListQueryKey, username];
    await client.cancelQueries({ queryKey: listKey, exact: true });
    client.setQueryData<{ kind: string; data: readonly Memo[] }>(listKey, (data) => (data?.kind === "ok" ? { ...data, data: data.data.filter((m) => m.id !== id) } : data));
    void client.invalidateQueries({ queryKey: listKey, exact: true });
  };

  const finish = (): void => {
    const memo = current.current;
    if (memo === null) return;
    current.current = null;
    setState(null);
    void forget(memo.id);
    if (mounted.current) onDeleted(memo);
    else client.removeQueries({ queryKey: [...memoQueryKey, String(memo.id)] });
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  return {
    state,
    open(memo: Memo, from: HTMLElement): void {
      opener.current = from;
      current.current = memo;
      setState({ memo, pending: false, error: null });
    },
    close(): void {
      current.current = null;
      setState(null);
      focus(opener);
    },
    async confirm(): Promise<void> {
      const memo = current.current;
      if (memo === null || state?.pending === true) return;
      setState({ memo, pending: true, error: null });
      const outcome = await deleteMemo(memo.id);
      // Đã xong từ trước (trang thấy 404 khi đang chờ).
      if (current.current !== memo) return;
      if (outcome === "gone") finishRef.current();
      else setState({ memo, pending: false, error: outcome });
    },
    finish,
  };
}
