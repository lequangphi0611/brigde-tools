import { DISMISSED_KEY, NOTIFIED_KEY } from "./reminder-logic.ts";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function read(key: string, storage: () => StorageLike): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null; // storage bị chặn: coi như chưa đóng / chưa thông báo
  }
}

function write(key: string, value: string, storage: () => StorageLike): void {
  try {
    storage().setItem(key, value);
  } catch {
    /* storage không dùng được: chỉ nhớ trong phiên của tab */
  }
}

export const loadDismissed = (storage: () => StorageLike = () => localStorage): string | null => read(DISMISSED_KEY, storage);
export const saveDismissed = (key: string, storage: () => StorageLike = () => localStorage): void => write(DISMISSED_KEY, key, storage);
export const loadNotified = (storage: () => StorageLike = () => localStorage): string | null => read(NOTIFIED_KEY, storage);
export const saveNotified = (key: string, storage: () => StorageLike = () => localStorage): void => write(NOTIFIED_KEY, key, storage);
