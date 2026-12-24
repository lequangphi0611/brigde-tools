import { useLayoutEffect, useState, type RefObject } from "react";
import type { Spot } from "./api.ts";
import { measureObstacles, visibleCorner, visibleWidth } from "./free-board-dom.ts";
import { boardRight, CHILD_CLEARANCE, childStart, clearSpot, TOPIC_CLEARANCE } from "./free-board.ts";

interface SpotChoice {
  /** Chỗ của form tạo (và của sticky tạo từ nó); `null` = bảng đang là lưới hoặc form đóng. */
  readonly formSpot: Spot | null;
  /** Gọi ngay lúc bấm "Thêm sticky", để form có chỗ từ lần vẽ đầu (nó tự cuộn mình vào khung nhìn). */
  readonly openForm: () => void;
  /** Chỗ cho sticky con của một việc ở sticky `parentId`; `undefined` = bảng đang là lưới. */
  readonly childSpot: (parentId: number) => Spot | undefined;
}

/**
 * Chọn chỗ cho thứ sắp đặt lên bảng tự do (159), đo dải tên thật. Chỗ của form tính một lần lúc mở: bảng đổi sau đó không dời form.
 * `drawn`: chỗ đang vẽ, `null` = đang là lưới.
 */
export function useSpotChoice(boardRef: RefObject<HTMLDivElement>, drawn: ReadonlyMap<number, Spot> | null, formOpen: boolean): SpotChoice {
  const [formSpot, setFormSpot] = useState<Spot | null>(null);

  const choose = (): Spot | null => {
    const board = boardRef.current;
    if (board === null || drawn === null) return null;
    return clearSpot(visibleCorner(board), TOPIC_CLEARANCE, measureObstacles(board, drawn));
  };
  /** Form mở sẵn (bảng trống) hay bảng vừa sang tự do lúc form đang mở. */
  const free = drawn !== null;
  useLayoutEffect(() => {
    if (!formOpen || !free) setFormSpot(null);
    else setFormSpot((current) => current ?? choose());
  }, [formOpen, free]);

  return {
    formSpot,
    openForm: () => setFormSpot((current) => (formOpen ? current : choose())),
    childSpot(parentId) {
      const board = boardRef.current;
      const parent = drawn?.get(parentId);
      const scroll = board?.parentElement;
      if (!board || !scroll || !drawn || !parent) return undefined;
      const start = childStart(parent, boardRight(visibleWidth(scroll), drawn.values()));
      return clearSpot(start, CHILD_CLEARANCE, measureObstacles(board, drawn));
    },
  };
}
