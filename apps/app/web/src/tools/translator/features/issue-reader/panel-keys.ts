import type { SequenceDirection } from "./issue-sequence.ts";

/** Phần của `KeyboardEvent` mà quy tắc cần; tách ra để unit test không cần DOM. */
export interface PanelKeyEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey?: boolean;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
  /** Phần tử đang nhận phím. */
  readonly target?: { readonly tagName?: string; readonly isContentEditable?: boolean } | null;
}

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Đang gõ ở ô nhập (input, textarea, select, contenteditable)? */
export const isTypingTarget = (target: PanelKeyEventLike["target"]): boolean =>
  target != null && (TYPING_TAGS.has((target.tagName ?? "").toUpperCase()) || target.isContentEditable === true);

/**
 * Phím j/k trong panel → hướng chuyển issue; mọi trường hợp khác `null`: có Ctrl/Alt/Meta, đang gõ IME, focus trong ô nhập.
 * Phím giữ lặp (`repeat`) vẫn chuyển (mỗi lần lặp một issue).
 */
export function panelKeyAction(e: PanelKeyEventLike): SequenceDirection | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing === true) return null;
  if (isTypingTarget(e.target)) return null;
  if (e.key === "j" || e.key === "J") return "next";
  if (e.key === "k" || e.key === "K") return "prev";
  return null;
}
