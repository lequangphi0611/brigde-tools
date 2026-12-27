/** Khối Status và label của Backlog đang mở hay gập (192 AC-10), chỉ nhớ ở trình duyệt. */
export const FILTERS_OPEN_KEY = "bridge-tools.backlog-filters";

type Store = Pick<Storage, "getItem" | "setItem">;

/** `window.localStorage` có thể ném ngay khi đọc thuộc tính (trình duyệt chặn lưu). */
const browserStore = (): Store | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export function readFiltersOpen(store: Store | undefined = browserStore()): boolean {
  try {
    return store?.getItem(FILTERS_OPEN_KEY) === "open";
  } catch {
    return false;
  }
}

export function saveFiltersOpen(open: boolean, store: Store | undefined = browserStore()): void {
  try {
    store?.setItem(FILTERS_OPEN_KEY, open ? "open" : "closed");
  } catch {
    /* Không nhớ được thì thôi. */
  }
}
