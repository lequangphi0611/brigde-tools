/**
 * Chuyển động mở / đóng một dòng nháp (201): đo chiều cao bằng JS rồi để CSS transition (`DraftEntry.module.css`, `.moving`). Giảm chuyển
 * động thì đổi ngay và cuộn cũng không mượt.
 */
export const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const FALLBACK_MS = 240;
const HOLD_MS = 180;

/** Huỷ lần chuyển động đang chạy của từng phần tử (không gọi `done` của nó). */
const running = new WeakMap<HTMLElement, () => void>();

/** Kéo `el` từ cao `from` tới chiều cao thật hiện tại; `done` chạy một lần khi xong (hay ngay khi không có chuyển động). */
export function animateHeight(el: HTMLElement, from: number, movingClass: string, done: () => void): void {
  running.get(el)?.();
  el.style.height = "";
  const to = el.offsetHeight;
  if (reducedMotion() || from === to) return done();
  el.style.height = `${from}px`;
  el.classList.add(movingClass);
  void el.offsetHeight;
  el.style.height = `${to}px`;
  const stop = () => {
    clearTimeout(fallback);
    el.removeEventListener("transitionend", onEnd);
    el.style.height = "";
    el.classList.remove(movingClass);
    running.delete(el);
  };
  const finish = () => {
    if (running.get(el) !== stop) return;
    stop();
    done();
  };
  const onEnd = (e: TransitionEvent) => {
    if (e.target === el && e.propertyName === "height") finish();
  };
  el.addEventListener("transitionend", onEnd);
  const fallback = setTimeout(finish, FALLBACK_MS);
  running.set(el, stop);
}

/** Giữ `el` đứng yên ở `top` trong lúc dòng phía trên đang co lại: bù cuộn từng khung hình. */
export function holdTop(el: HTMLElement, top: number): void {
  const started = performance.now();
  const step = () => {
    if (!el.isConnected) return;
    const moved = el.getBoundingClientRect().top - top;
    if (moved !== 0) window.scrollBy(0, moved);
    if (!reducedMotion() && performance.now() - started < HOLD_MS) requestAnimationFrame(step);
  };
  step();
}
