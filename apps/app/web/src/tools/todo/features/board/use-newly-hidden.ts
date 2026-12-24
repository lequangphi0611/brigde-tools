import { useLayoutEffect, useRef } from "react";
import { newlyHidden } from "./board-tree.ts";

/** Gọi `onHidden` khi có sticky vừa ẩn khỏi lưới (158), so với lần vẽ trước. Lần đầu không có gì để so. */
export function useNewlyHidden(
  visible: readonly number[],
  tree: { readonly stickies: ReadonlyArray<{ readonly id: number }> },
  onHidden: (stickyIds: readonly number[]) => void,
): void {
  const before = useRef<readonly number[]>([]);
  useLayoutEffect(() => {
    const hidden = newlyHidden(before.current, visible, tree);
    before.current = visible;
    if (hidden.length > 0) onHidden(hidden);
  });
}
