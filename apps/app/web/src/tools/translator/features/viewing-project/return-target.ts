/** Khoá trong `history.state` của mục `/projects`: màn mà người dùng đang ở khi bấm ô project trên sidebar. */
export const FROM_KEY = "projectSwitchFrom";

/** Ô sidebar ghi màn hiện tại vào state; trên chính `/projects` thì giữ giá trị cũ. */
export function fromState(onProjects: boolean, currentHref: string, currentState: unknown): Record<string, string> {
  const kept = readFrom(currentState);
  const from = onProjects ? kept : currentHref;
  return from === null ? {} : { [FROM_KEY]: from };
}

/** Màn trước lưu trong state; `null` khi vào thẳng `/projects` (không có màn trước trong app). */
export function readFrom(state: unknown): string | null {
  if (typeof state !== "object" || state === null) return null;
  const v = (state as Record<string, unknown>)[FROM_KEY];
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : null;
}
