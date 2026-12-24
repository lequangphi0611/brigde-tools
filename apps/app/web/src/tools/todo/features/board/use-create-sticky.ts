import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { postSticky, todoBoardQueryKey, type Spot, type StickyDto } from "./api.ts";
import { checkStickyName, stickyNamed, withSticky } from "./board-logic.ts";
import { patchBoard, quickAddQueue } from "./board-stores.ts";
import { newClientKey } from "./client-key.ts";
import { todoCopy } from "./copy.ts";
import { createStickyKey } from "./sticky-key.ts";

/** Tạo sticky từ form. Luật của khoá phía client ở `sticky-key.ts`. */
export function useCreateSticky(stickies: readonly StickyDto[], onCreated: (sticky: StickyDto) => void) {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [keys] = useState(() => createStickyKey(newClientKey));
  /** Cờ đồng bộ chống bấm hai lần; `sending` là bản để vẽ (`isPending` trễ một nhịp, "Huỷ" phải khoá ngay). */
  const busyRef = useRef(false);
  const [sending, setSending] = useState(false);

  const mutation = useMutation({
    mutationFn: (body: { readonly name: string; readonly color: number; readonly clientKey: string; readonly spot?: Spot }) => postSticky(body),
    onMutate: () => ({ owner: quickAddQueue.snapshot().owner }),
    async onSuccess(result, body, context) {
      // Đã đăng xuất hay đổi người trong lúc gửi: không đưa gì vào bảng của người sau.
      if (context.owner !== quickAddQueue.snapshot().owner) {
        busyRef.current = false;
        setSending(false);
        return;
      }
      if (result.kind === "ok") {
        await patchBoard(client, (board) => withSticky(board, result.data));
        void client.invalidateQueries({ queryKey: todoBoardQueryKey });
        onCreated(result.data);
        return;
      }
      busyRef.current = false;
      setSending(false);
      const code = result.kind === "http" ? result.code : "";
      keys.failed(code);
      if (code === "sticky_name_taken") setError(todoCopy.nameTaken(stickyNamed(stickies, body.name)?.name ?? body.name));
      else if (code === "sticky_limit") setError(todoCopy.stickyLimit);
      else setError(todoCopy.stickyFailed);
    },
  });

  const submit = (raw: string, color: number, spot: Spot | null): void => {
    if (busyRef.current) return;
    const name = checkStickyName(raw);
    if (name.kind !== "ok") {
      setError(name.kind === "empty" ? todoCopy.nameEmpty : todoCopy.nameTooLong(name.length));
      return;
    }
    busyRef.current = true;
    setSending(true);
    setError(null);
    mutation.mutate({ name: name.text, color, clientKey: keys.take(name.text, color), ...(spot === null ? {} : { spot }) });
  };

  return { submit, error, pending: sending };
}
