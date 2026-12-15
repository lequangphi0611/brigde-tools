import { useCallback, useState, useSyncExternalStore } from "react";
import { DISMISSED_KEY } from "./reminder-logic.ts";
import { loadDismissed, saveDismissed } from "./reminder-storage.ts";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  // Tab khác của cùng trình duyệt: sự kiện `storage`. Tab này: báo trực tiếp khi đóng.
  const onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === DISMISSED_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  listeners.add(onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    listeners.delete(onChange);
  };
}

/**
 * Mốc nhắc đã đóng ở trình duyệt này (092 D-8): `localStorage["worklog-reminder-dismissed"] = "<today> <time>"`, giữ sau tải lại, đồng bộ
 * mọi tab qua sự kiện `storage`. Storage bị chặn: vẫn ẩn ở tab này.
 */
export function useDismissedReminder(): { readonly dismissed: string | null; readonly dismiss: (key: string) => void } {
  const [local, setLocal] = useState<string | null>(null);
  const stored = useSyncExternalStore(subscribe, () => loadDismissed());
  const dismiss = useCallback((key: string) => {
    saveDismissed(key);
    setLocal(key);
    for (const l of listeners) l();
  }, []);
  return { dismissed: stored ?? local, dismiss };
}
