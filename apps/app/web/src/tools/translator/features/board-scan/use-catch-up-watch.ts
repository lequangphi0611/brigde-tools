import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { fetchScanRows, scanWatchQueryKey } from "./api.ts";
import { SCAN_WATCH_MS, scanChanges, type ScanChange } from "./board-scan-logic.ts";

/**
 * Theo dõi quét bù cho trang không tự tải lại theo tín hiệu đẩy (trang Dữ liệu): `catching` là các board đang `catching_up` trên màn.
 * Còn board thì đọc `GET /api/projects/manage` mỗi vài giây; rỗng thì không hỏi. Board thôi chờ thì gọi `onChange` đúng một lần cho
 * board đó (tới khi nó rời `catching`).
 */
export function useCatchUpWatch(catching: readonly number[], onChange: (changes: readonly ScanChange[]) => void): void {
  const { data } = useQuery({
    queryKey: scanWatchQueryKey(catching),
    queryFn: fetchScanRows,
    enabled: catching.length > 0,
    refetchInterval: SCAN_WATCH_MS,
    gcTime: 0,
  });
  const reported = useRef<ReadonlySet<number>>(new Set());
  const live = useRef({ catching, onChange });
  live.current = { catching, onChange };
  useEffect(() => {
    if (data === undefined) return;
    const watched = live.current.catching;
    const changes = scanChanges(watched, data).filter((c) => !reported.current.has(c.seq));
    reported.current = new Set([...reported.current, ...changes.map((c) => c.seq)].filter((seq) => watched.includes(seq)));
    if (changes.length > 0) live.current.onChange(changes);
  }, [data]);
}
