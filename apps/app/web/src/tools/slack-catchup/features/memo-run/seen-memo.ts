/** Id memo đã kết thúc mà người dùng đã nhìn thấy (chỉ một con số, không tên channel). Không đọc hay ghi được thì khung luôn đầy đủ. */
const KEY = "slack-catchup.memo-seen";

export function readSeenMemo(): number | null {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeSeenMemo(id: number): void {
  try {
    window.localStorage.setItem(KEY, String(id));
  } catch {
    // Bị chặn hay đầy: chỉ mất việc tự thu gọn.
  }
}
