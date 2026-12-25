/**
 * Địa chỉ và chỗ cuộn lúc rời của từng mục menu trong tab này (192 AC-6). Chỉ ở bộ nhớ: tải lại trang là quên.
 * Ở `shared/` vì ba nơi cùng chạm: menu ghi và đọc, đăng xuất xoá, ô project báo đổi project.
 */
export interface Visit {
  readonly href: string;
  readonly y: number;
  /** State của app trên mục lịch sử lúc rời (`visitState`): đẩy lại cùng `href`. */
  readonly state: Readonly<Record<string, unknown>>;
}

/**
 * Khoá không đem sang mục lịch sử mới: khoá nội bộ của router (`key`, `__…`) và dấu của panel issue (`issuePanel…`), vì chúng nói về chỗ đứng
 * của mục trong lịch sử; chép sang thì "Đóng" panel lùi nhầm trang.
 */
const tiedToEntry = (key: string): boolean => key === "key" || key.startsWith("__") || key.startsWith("issuePanel");

const leaveStates = new Set<() => object>();

/**
 * Trang đang giữ thứ chỉ sống trong component (vd. vừa bấm "Đánh dấu chưa đọc") đăng ký để nó đi theo địa chỉ được nhớ. Giá trị đè state của
 * mục lịch sử. Trả hàm gỡ đăng ký.
 */
export function registerLeaveState(read: () => object): () => void {
  leaveStates.add(read);
  return () => void leaveStates.delete(read);
}

/** State cần giữ khi rời trang: phần của app trong `entryState`, rồi tới phần trang đang mở khai thêm. */
export function visitState(entryState: unknown): Record<string, unknown> {
  const state = Object.fromEntries(Object.entries((entryState ?? {}) as object).filter(([key]) => !tiedToEntry(key)));
  for (const read of leaveStates) Object.assign(state, read());
  return state;
}

/** `null`: chưa biết ai đang đăng nhập (hoặc vừa đăng xuất), không nhớ gì. */
let owner: string | null = null;
const visits = new Map<string, Visit & { readonly tool: string }>();
const scopes = new Map<string, string>();

export function setVisitOwner(username: string): void {
  if (username !== owner) visits.clear();
  owner = username;
}

export function forgetVisits(): void {
  owner = null;
  visits.clear();
  scopes.clear();
}

/**
 * Tool báo dữ liệu của nó đang thuộc phạm vi nào (translator: project đang xem). Đổi phạm vi thì quên địa chỉ của tool đó, để không đem bộ lọc
 * hay issue của phạm vi cũ sang phạm vi mới.
 */
export function setVisitScope(tool: string, scope: string): void {
  const previous = scopes.get(tool);
  scopes.set(tool, scope);
  if (previous === undefined || previous === scope) return;
  for (const [id, visit] of visits) if (visit.tool === tool) visits.delete(id);
}

export function rememberVisit(tool: string, itemId: string, visit: Visit): void {
  if (owner !== null) visits.set(itemId, { ...visit, tool });
}

export function recallVisit(itemId: string): Visit | undefined {
  const found = visits.get(itemId);
  return found && { href: found.href, y: found.y, state: found.state };
}
