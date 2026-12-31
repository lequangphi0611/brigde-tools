import { DISMISSED_KEY, NOTIFIED_KEY } from "./reminder-logic.ts";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readStored(key: string, storage: () => StorageLike = () => localStorage): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null; // storage bị chặn: coi như chưa đóng / chưa thông báo
  }
}

export function writeStored(key: string, value: string, storage: () => StorageLike = () => localStorage): void {
  try {
    storage().setItem(key, value);
  } catch {
    /* storage không dùng được: chỉ nhớ trong phiên của tab */
  }
}

export const loadDismissed = (storage: () => StorageLike = () => localStorage): string | null => readStored(DISMISSED_KEY, storage);
export const saveDismissed = (key: string, storage: () => StorageLike = () => localStorage): void => writeStored(DISMISSED_KEY, key, storage);
export const loadNotified = (storage: () => StorageLike = () => localStorage): string | null => readStored(NOTIFIED_KEY, storage);
export const saveNotified = (key: string, storage: () => StorageLike = () => localStorage): void => writeStored(NOTIFIED_KEY, key, storage);
