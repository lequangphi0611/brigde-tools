export type ViewMode = "parallel" | "vi";

export const VIEW_MODE_KEY = "issuePage.viewMode";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Đọc chế độ hiển thị đã lưu; lỗi (storage bị chặn) hoặc giá trị lạ thì `parallel`. */
export function loadViewMode(storage: () => StorageLike = () => localStorage): ViewMode {
  try {
    return storage().getItem(VIEW_MODE_KEY) === "vi" ? "vi" : "parallel";
  } catch {
    return "parallel";
  }
}

/** Lưu chế độ hiển thị; lỗi thì bỏ qua (chế độ vẫn đổi trong phiên). */
export function saveViewMode(mode: ViewMode, storage: () => StorageLike = () => localStorage): void {
  try {
    storage().setItem(VIEW_MODE_KEY, mode);
  } catch {
    /* storage không dùng được: không nhớ lựa chọn */
  }
}
