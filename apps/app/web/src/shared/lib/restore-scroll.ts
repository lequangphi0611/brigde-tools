/** Chờ nội dung tối đa bấy lâu; quá thì cuộn tới `fallback`. */
const WAIT_MS = 2000;

/**
 * Đặt lại chỗ cuộn của trang sau khi chuyển trang, khi nội dung về đủ: `target` trả `null` thì chờ khung hình sau. Người dùng tự cuộn, gõ
 * hay bấm trong lúc chờ thì thôi.
 */
export function restoreScroll(target: () => number | null, fallback: number): void {
  const until = performance.now() + WAIT_MS;
  const inputs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  let stopped = false;
  const stop = (): void => {
    stopped = true;
  };
  inputs.forEach((type) => window.addEventListener(type, stop, { passive: true, once: true }));
  const done = (): void => inputs.forEach((type) => window.removeEventListener(type, stop));
  const step = (): void => {
    if (stopped) return done();
    const y = target();
    if (y === null && performance.now() < until) return void requestAnimationFrame(step);
    window.scrollTo(0, y ?? fallback);
    done();
  };
  requestAnimationFrame(step);
}
