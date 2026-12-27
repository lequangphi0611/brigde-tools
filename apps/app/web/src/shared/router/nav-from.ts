/**
 * Trang mở ra từ một danh sách (vd. issue mở trang đầy đủ từ Backlog) ghi danh sách đó vào history state, để menu và đường dẫn sáng đúng mục
 * thay vì mục mặc định của route (192 A2). Giá trị là `to` của mục menu, vd. `/backlog`.
 */
const KEY = "navFrom";

/** Dùng cho `state` của `Link` / `navigate`. */
export const navFromState = (to: string): object => ({ [KEY]: to });

export function readNavFrom(state: unknown): string | undefined {
  const value = (state as { readonly [KEY]?: unknown } | null | undefined)?.[KEY];
  return typeof value === "string" ? value : undefined;
}
