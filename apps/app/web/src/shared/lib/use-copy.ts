import { useState } from "react";

export type CopyState = "idle" | "copied" | "fallback";

/** Chọn sẵn chữ của một phần tử (ô nhập hoặc đoạn chữ) để người dùng nhấn Ctrl+C. */
export function selectContents(el: HTMLElement | null): void {
  if (el === null) return;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    el.focus();
    el.select();
    return;
  }
  const selection = window.getSelection();
  if (selection === null) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * Sao chép bằng `navigator.clipboard` (chỉ có ở secure context). Không có hay bị từ chối (vd. HTTP qua IP LAN, 032) thì chọn sẵn chữ
 * rồi báo `fallback` (hướng dẫn Ctrl+C). Không dùng `document.execCommand`.
 */
export function useCopy(getTarget: () => HTMLElement | null): { readonly state: CopyState; readonly copy: (text: string) => Promise<void>; readonly reset: () => void } {
  const [state, setState] = useState<CopyState>("idle");
  const copy = async (text: string): Promise<void> => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText !== undefined) {
      try {
        await navigator.clipboard.writeText(text);
        setState("copied");
        return;
      } catch {
        // rơi xuống dự phòng
      }
    }
    selectContents(getTarget());
    setState("fallback");
  };
  return { state, copy, reset: () => setState("idle") };
}
