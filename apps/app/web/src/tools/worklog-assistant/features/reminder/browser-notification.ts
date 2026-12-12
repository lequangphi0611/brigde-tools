import { notifyPermissionOf, type NotifyPermission, type ReminderNotification } from "./reminder-logic.ts";

/**
 * Lớp mỏng quanh Web Notification (092 D-8). Trên origin không an toàn (`isSecureContext` false, vd. HTTP LAN) không đụng API `Notification`
 * nào. Không Service Worker, không Push API.
 */
export function currentNotifyPermission(): NotifyPermission {
  const secure = window.isSecureContext;
  const supported = "Notification" in window;
  return notifyPermissionOf({ secure, supported, ...(secure && supported ? { permission: Notification.permission } : {}) });
}

/** Chỉ gọi từ thao tác bấm nút của người dùng (trình duyệt chặn lời xin quyền không có thao tác). */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (currentNotifyPermission() !== "default") return currentNotifyPermission();
  try {
    await Notification.requestPermission();
  } catch {
    /* trình duyệt từ chối lời gọi: đọc lại trạng thái */
  }
  return currentNotifyPermission();
}

/** Hiện thông báo (đã kiểm quyền `granted`); bấm thông báo → đưa tab lên trước. */
export function showReminderNotification(n: ReminderNotification): void {
  try {
    const shown = new Notification(n.title, { body: n.body, tag: n.tag });
    shown.onclick = () => {
      window.focus();
      shown.close();
    };
  } catch {
    /* trình duyệt không cho tạo thông báo từ trang (vd. Chrome Android): banner vẫn nhắc */
  }
}
