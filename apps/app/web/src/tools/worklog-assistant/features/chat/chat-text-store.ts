import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";

/**
 * Câu chat đang gõ mà chưa gửi (192 AC-12): sống trong phiên của tab để sang trang khác rồi quay lại vẫn còn. Máy dùng chung: lưu kèm tên
 * người gõ (người khác đăng nhập cùng tab không thấy) và xoá khi đăng xuất hoặc khi người khác đăng nhập. Storage hỏng hay bị chặn thì chỉ là không nhớ.
 */
const KEY = "bridge-tools.worklog-chat-text";

type TextStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createChatTextStore(storageOf: () => TextStorage) {
  const attempt = <T>(run: (storage: TextStorage) => T, fallback: T): T => {
    try {
      return run(storageOf());
    } catch {
      return fallback;
    }
  };
  const saved = (): { readonly user: string; readonly text: string } | null =>
    attempt((storage) => {
      const value = JSON.parse(storage.getItem(KEY) ?? "null") as { user?: unknown; text?: unknown } | null;
      return typeof value?.user === "string" && typeof value.text === "string" ? { user: value.user, text: value.text } : null;
    }, null);
  const clear = (): void => attempt((storage) => storage.removeItem(KEY), undefined);
  const sentListeners = new Set<(text: string) => void>();

  return {
    read(user: string | null): string {
      const value = saved();
      return user !== null && value?.user === user ? value.text : "";
    },
    write(user: string | null, text: string): void {
      if (text === "") clear();
      else if (user !== null) attempt((storage) => storage.setItem(KEY, JSON.stringify({ user, text })), undefined);
    },
    /** Lượt gửi `text` đã xong, kể cả khi trang không còn mở: bỏ chữ đã lưu nếu vẫn là câu đó. */
    sent(text: string): void {
      if (saved()?.text === text) clear();
      sentListeners.forEach((listener) => listener(text));
    },
    /** Trang đang mở (kể cả trang mở lại giữa lượt) nghe để xoá chữ trong ô. Trả hàm gỡ. */
    onSent(listener: (text: string) => void): () => void {
      sentListeners.add(listener);
      return () => void sentListeners.delete(listener);
    },
    /** `user` vừa đăng nhập (phiên trước có thể đã hết hạn, không qua đăng xuất): chữ của người khác thì bỏ hẳn. */
    claim(user: string): void {
      const value = saved();
      if (value !== null && value.user !== user) clear();
    },
    clear,
  };
}

export const chatTextStore = createChatTextStore(() => window.sessionStorage);

onSignIn((username) => chatTextStore.claim(username));
onSignOut(() => chatTextStore.clear());
