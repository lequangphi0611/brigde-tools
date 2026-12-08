/** Khoá trong `history.state` của mục `/projects`: màn mà người dùng đang ở khi bấm ô project trên sidebar. */
export const FROM_KEY = "projectSwitchFrom";

/** Ô sidebar ghi màn hiện tại vào state; trên chính `/projects` thì giữ giá trị cũ. */
export function fromState(onProjects: boolean, currentHref: string, currentState: unknown): Record<string, string> {
  const kept = readFrom(currentState);
  const from = onProjects ? kept : withoutProjectParam(currentHref);
  return from === null ? {} : { [FROM_KEY]: from };
}

/** Bỏ tham số `project` khỏi href: quay về không áp lại link chuyển project (có thể trỏ project đã bị gỡ → 404). */
export function withoutProjectParam(href: string): string {
  const q = href.indexOf("?");
  if (q < 0) return href;
  const h = href.indexOf("#", q);
  const query = href.slice(q + 1, h < 0 ? undefined : h);
  const params = new URLSearchParams(query);
  params.delete("project");
  const rest = params.toString();
  return href.slice(0, q) + (rest === "" ? "" : `?${rest}`) + (h < 0 ? "" : href.slice(h));
}

/** Màn trước lưu trong state; `null` khi vào thẳng `/projects` (không có màn trước trong app). */
export function readFrom(state: unknown): string | null {
  if (typeof state !== "object" || state === null) return null;
  const v = (state as Record<string, unknown>)[FROM_KEY];
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : null;
}
