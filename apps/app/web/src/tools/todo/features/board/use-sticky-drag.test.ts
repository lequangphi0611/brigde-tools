import { createElement, type PointerEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useStickyDrag, type StickyDragOptions } from "./use-sticky-drag.ts";

/** Lấy các handler qua một lượt vẽ ở server: phần thử ở đây chỉ dùng ref, không cần vẽ lại. */
function handlersOf(options: StickyDragOptions) {
  let handlers: ReturnType<typeof useStickyDrag>["handlers"] | undefined;
  const Probe = () => {
    handlers = useStickyDrag(options).handlers;
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return handlers!;
}

const rect = () => ({ left: 0, top: 0 });
const headerOf = (stickyId: number) => {
  const card = { dataset: { stickyId: String(stickyId) }, getBoundingClientRect: rect };
  return { closest: (selector: string) => (selector === '[data-testid="todo-sticky"]' ? card : selector === "header" ? {} : null) };
};
const board = {
  parentElement: { clientWidth: 1000 },
  offsetHeight: 500,
  getBoundingClientRect: rect,
  hasPointerCapture: () => false,
  releasePointerCapture: () => undefined,
  setPointerCapture: () => undefined,
};
const pointer = (pointerId: number, x: number, target: unknown = null) =>
  ({ pointerId, button: 0, isPrimary: true, clientX: x, clientY: 0, target, currentTarget: board }) as unknown as PointerEvent<HTMLElement>;

describe("kéo sticky (159 AC-2)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lần nhấn cũ còn sót (mất pointerup) thì dọn rồi nhận lần nhấn mới", () => {
    const listeners = new Set<unknown>();
    vi.stubGlobal("window", { addEventListener: (_: string, f: unknown) => void listeners.add(f), removeEventListener: (_: string, f: unknown) => void listeners.delete(f) });
    vi.stubGlobal("getComputedStyle", () => ({ paddingLeft: "0px", paddingRight: "0px" }));
    const onMove = vi.fn();
    const handlers = handlersOf({
      boardRef: { current: board as unknown as HTMLDivElement },
      enabled: true,
      visible: [1, 2],
      drawn: new Map([
        [1, { x: 0, y: 0 }],
        [2, { x: 300, y: 0 }],
      ]),
      onMove,
      onArrange: vi.fn(),
    });
    handlers.onPointerDown(pointer(1, 0, headerOf(1)));
    handlers.onPointerDown(pointer(2, 0, headerOf(2)));
    handlers.onPointerMove(pointer(2, 50));
    handlers.onPointerUp(pointer(2, 50));
    expect(onMove).toHaveBeenCalledWith(2, { x: 50, y: 0 });
    expect(listeners.size).toBe(0);
  });
});
