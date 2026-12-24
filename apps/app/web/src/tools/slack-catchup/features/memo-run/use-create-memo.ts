import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchLatest, postMemo } from "./api.ts";
import { startBody, type Draft, type Latest, type StartOutcome } from "./memo-run-logic.ts";
import { latestKeyOf, reloadLatest, useApplyMemo } from "./use-memo-latest.ts";

export type Settled = Exclude<StartOutcome, { kind: "created" }> | { readonly kind: "created" };

interface Options {
  readonly username: string | null;
  /** Ngay trước khi gửi (chạy lại: thay lựa chọn trên trang). */
  readonly beforeSend: (draft: Draft) => void;
  /** Có kết quả và hộp đã đóng. Không gọi khi người dùng đóng hộp giữa chừng. */
  readonly onSettled: (outcome: Settled, draft: Draft) => void;
}

/**
 * Đường duy nhất gửi `POST …/memos`: `open` mở hộp xác nhận, `submit` (nút trong hộp) mới gửi. Bấm liên tiếp vẫn một request; đóng hộp hay
 * rời trang thì cắt. Không tự thử lại.
 */
export function useCreateMemo({ username, beforeSend, onSettled }: Options) {
  const client = useQueryClient();
  const apply = useApplyMemo(username);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const running = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [restore, setRestore] = useState(0);
  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );
  useEffect(() => {
    if (restore > 0) opener.current?.focus();
  }, [restore]);

  const finish = (): void => {
    running.current = null;
    setPending(false);
    setDraft(null);
  };

  const open = (next: Draft, from: HTMLElement | null): void => {
    opener.current = from;
    setDraft(next);
  };

  const close = (): void => {
    const sent = running.current !== null;
    running.current?.abort();
    finish();
    setRestore((n) => n + 1);
    // Memo có thể đã kịp tạo.
    if (sent) void reloadLatest(client, latestKeyOf(username));
  };

  const submit = async (): Promise<void> => {
    if (draft === null || running.current !== null) return;
    const controller = new AbortController();
    running.current = controller;
    setPending(true);
    const key = latestKeyOf(username);
    const before = client.getQueryData<Latest>(key);
    beforeSend(draft);
    let outcome = await postMemo(startBody(draft), controller.signal);
    if (controller.signal.aborted) return;

    let settled: Settled;
    if (outcome.kind === "created") {
      await apply(outcome.memo);
      settled = { kind: "created" };
    } else {
      // Mất câu trả lời, hoặc memo của chính mình chạy từ tab khác: đọc lại trước khi báo lỗi.
      const read = await fetchLatest(controller.signal);
      if (controller.signal.aborted) return;
      settled = outcome;
      if (read.kind === "ok") {
        const memo = read.data.memo;
        // Id mới xuất hiện sau lần gửi bị mất câu trả lời: memo đã tạo (có thể đã xong), báo lỗi là xúi bấm tốn tiền lần nữa.
        const createdAnyway =
          memo !== null &&
          (outcome.kind === "failed" || outcome.kind === "memo_running") &&
          (memo.status === "running" || (outcome.kind === "failed" && before !== undefined && memo.id !== before.memo?.id));
        if (createdAnyway) settled = { kind: "created" };
        await client.cancelQueries({ queryKey: key, exact: true });
        client.setQueryData<Latest>(key, read.data);
      } else if (outcome.kind === "ai_unavailable") {
        const reason = outcome.reason;
        client.setQueryData<Latest>(key, (current) => (current === undefined ? current : { ...current, aiUnavailable: reason }));
      }
    }
    if (controller.signal.aborted) return;
    finish();
    onSettled(settled, draft);
  };

  return { draft, pending, open, close, submit: () => void submit() };
}
