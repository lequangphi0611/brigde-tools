/**
 * Hoãn một việc làm đổi chỗ trên màn (158: ẩn sticky lúc focus rời) tới sau cú bấm đang dở: `blur` xảy ra ở `mousedown`, dồn lưới ngay thì
 * `mouseup` trúng thứ khác và cú bấm mất.
 */
export function createPointerGate(target: EventTarget, schedule: (run: () => void) => void = (run) => void setTimeout(run, 0)) {
  let down = false;
  const waiting = new Set<() => void>();
  target.addEventListener("pointerdown", () => (down = true), true);
  const release = (): void => {
    down = false;
    if (waiting.size === 0) return;
    // `click` được phát ngay sau `pointerup`, trước nhịp này.
    schedule(() => {
      if (down) return;
      const run = [...waiting];
      waiting.clear();
      for (const act of run) act();
    });
  };
  // Menu chuột phải và kéo thả nuốt mất `pointerup`.
  for (const type of ["pointerup", "pointercancel", "contextmenu", "dragend"]) target.addEventListener(type, release, true);
  return {
    /** Chạy ngay nếu không đang nhấn. Truyền lại cùng một hàm thì chỉ chạy một lần. */
    after(act: () => void): void {
      if (down) waiting.add(act);
      else act();
    },
  };
}

let shared: ReturnType<typeof createPointerGate> | null = null;

/** Gọi trước cú bấm đầu tiên (lúc thẻ gắn vào trang) để kịp nghe `pointerdown`. */
export const pointerGate = (): ReturnType<typeof createPointerGate> => (shared ??= createPointerGate(document));
