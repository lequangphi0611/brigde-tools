import { useLayoutEffect, type RefObject } from "react";
import type { Spot } from "./api.ts";
import { spotQueue } from "./board-stores.ts";

const STICKY_MOVE = '[data-testid^="todo-sticky-move-"]';

/**
 * Dời bằng nút có thể đưa thẻ ra ngoài khung nhìn: ⋯ của thẻ đang dời phải còn thấy (159; menu nổi đứng yên nên không tự kéo bảng). Chỉ khi
 * chính tab này còn lệnh dời của sticky đó, để toạ độ đổi từ tab khác không kéo trang.
 */
export function useMoveButtonInView(sectionRef: RefObject<HTMLElement>, stickyId: number, spot: Spot | null): void {
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!active || !sectionRef.current?.contains(active) || !active.matches(STICKY_MOVE)) return;
    const mine = spotQueue.snapshot().steps.some((step) => step.kind === "moves" && step.moves.has(stickyId));
    if (mine) sectionRef.current.querySelector('[data-testid="todo-sticky-actions"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [spot?.x, spot?.y]);
}
