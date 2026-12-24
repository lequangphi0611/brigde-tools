/**
 * Sau khi một sticky ẩn, lưới dồn chỗ: "Xong việc gốc" và "Hiện lại" không nhận bấm một nhịp, để cú bấm thứ hai của bấm đúp không trúng thứ vừa
 * trượt tới dưới con trỏ (158 AC-9).
 */
const LOCK_MS = 500;
let lockedUntil = 0;

export const hideLock = {
  start(): void {
    lockedUntil = Date.now() + LOCK_MS;
  },
  locked: (): boolean => Date.now() < lockedUntil,
};
