import { useCallback, useEffect, useRef, useState } from "react";
import { scanCopy, type BoardScanAction, type ScanChange } from "../../../tools/translator/features/board-scan/index.ts";
import type { ProjectRemoved } from "../../../tools/translator/features/project-removal/index.ts";
import type { BoardScanDto } from "../../../tools/translator/shared/board-scan.ts";
import type { IdleBoardDto, PausedBoardDto } from "./api.ts";
import { dataCopy as copy } from "./data-copy.ts";
import { boardName, type BoardArea, type BoardResult } from "./data-logic.ts";

export type BoardDialog =
  | { readonly kind: "remove"; readonly board: IdleBoardDto | PausedBoardDto; readonly area: BoardArea }
  | { readonly kind: "scan"; readonly action: BoardScanAction; readonly board: IdleBoardDto | PausedBoardDto; readonly area: BoardArea; readonly scan: BoardScanDto };

type Focus = { readonly to: "heading"; readonly area: BoardArea } | { readonly to: "row"; readonly seq: number; readonly action: BoardScanAction };

interface Outcome {
  readonly result: BoardResult | null;
  readonly focus: Focus | null;
}

interface Reloaded {
  readonly dataUpdatedAt: number;
}

const pausedRowSeq = (): number | null => {
  const seq = document.activeElement?.closest('[data-testid="data-paused-board"]')?.getAttribute("data-seq");
  return seq === null || seq === undefined ? null : Number(seq);
};

/**
 * Thao tác trên board ở trang Dữ liệu (gỡ, tạm dừng, quét lại, quét bù xong): tải lại trang **một lần**, và câu kết quả, focus chỉ áp
 * khi bảng đã theo số mới. Câu ở lại tới thao tác kế.
 */
export function useBoardActions(reload: () => Promise<Reloaded>, dataUpdatedAt: number) {
  const [dialog, setDialog] = useState<BoardDialog | null>(null);
  const [result, setResult] = useState<BoardResult | null>(null);
  const [pending, setPending] = useState<(Outcome & { readonly stamp: number }) | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const opener = useRef<{ readonly button: HTMLElement; readonly area: BoardArea } | null>(null);
  const idleHeading = useRef<HTMLHeadingElement>(null);
  const pausedHeading = useRef<HTMLHeadingElement>(null);

  const settle = useCallback(
    async (outcome: Outcome): Promise<void> => {
      const { dataUpdatedAt: stamp } = await reload();
      setPending({ ...outcome, stamp });
    },
    [reload],
  );
  useEffect(() => {
    if (pending === null || dataUpdatedAt < pending.stamp) return;
    if (pending.result !== null) setResult(pending.result);
    if (pending.focus !== null) setFocus(pending.focus);
    setPending(null);
  }, [pending, dataUpdatedAt]);

  useEffect(() => {
    if (focus === null) return;
    const button = focus.to === "row" ? document.querySelector<HTMLElement>(`[data-testid="data-paused-board"][data-seq="${focus.seq}"] [data-testid="data-paused-${focus.action}"]`) : null;
    // Hết board đang tạm dừng thì khối không còn: về tiêu đề khối board không ai mở.
    const heading = (focus.to === "row" || focus.area === "paused" ? pausedHeading.current : null) ?? idleHeading.current;
    (button ?? heading)?.focus();
    setFocus(null);
  }, [focus]);

  // Hộp đóng rồi nút đã mở nó mới nhận focus được (hộp modal làm phần còn lại inert).
  useEffect(() => {
    if (dialog !== null || opener.current === null) return;
    const { button, area } = opener.current;
    opener.current = null;
    // Hàng đã rời bảng lúc hộp đang mở (quét bù xong, gỡ ở nơi khác): nút không còn, về tiêu đề khối.
    if (button.isConnected) button.focus();
    else setFocus({ to: "heading", area });
  }, [dialog]);

  const open = (next: BoardDialog, from: HTMLElement): void => {
    setResult(null);
    opener.current = { button: from, area: next.area };
    setDialog(next);
  };
  /** Đóng hộp mà thao tác xong hay board đã mất: không trả focus về nút cũ. */
  const leave = (): void => {
    opener.current = null;
    setDialog(null);
  };

  return {
    dialog,
    result,
    idleHeading,
    pausedHeading,
    open,
    close: (current: BoardDialog, refresh: boolean): void => {
      if (!refresh) return setDialog(null);
      leave();
      void settle({ result: null, focus: { to: "heading", area: current.area } });
    },
    removed: (current: BoardDialog, { purgedIssues, keptIssues }: ProjectRemoved): Promise<void> => {
      leave();
      const text = copy.idle.removed(boardName(current.board), purgedIssues, keptIssues);
      return settle({ result: { kind: "removed", area: current.area, text }, focus: { to: "heading", area: current.area } });
    },
    /** Hộp giữ trạng thái đang gửi tới khi trang đã đọc lại. */
    scanned: async (current: Extract<BoardDialog, { kind: "scan" }>, scan: BoardScanDto): Promise<void> => {
      const name = boardName(current.board);
      const text = current.action === "pause" ? scanCopy.pausedDone(name) : scanCopy.resumedDone(name);
      // Từ bảng không ai mở thì hàng đã sang khối khác; ở khối tạm dừng thì focus về nút mới của chính hàng.
      const next: Focus = current.area === "idle" ? { to: "heading", area: "paused" } : { to: "row", seq: current.board.seq, action: scan.state === "paused" ? "resume" : "pause" };
      await settle({ result: { kind: "scan", area: "paused", text }, focus: next });
      leave();
    },
    /** Board đang chờ quét bù đã đổi trạng thái; chỉ dời focus khi nó đang ở hàng vừa rời khối. */
    caughtUp: (changes: readonly ScanChange[], paused: readonly PausedBoardDto[]): void => {
      const done = changes.filter((c) => c.state === "on").flatMap((c) => paused.find((b) => b.seq === c.seq) ?? []);
      const focused = pausedRowSeq();
      const lost = changes.some((c) => c.seq === focused && (c.state === "on" || c.state === "removed"));
      void settle({
        result: done.length === 0 ? null : { kind: "scan", area: "paused", text: scanCopy.caughtUp(done.map(boardName)) },
        focus: lost ? { to: "heading", area: "paused" } : null,
      });
    },
  };
}
