import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchScanRows, scanWatchQueryKey } from "./api.ts";
import { SCAN_WATCH_MS, scanChanges, stillReported, unreported, type ScanChange } from "./board-scan-logic.ts";

/**
 * Theo dõi quét bù cho trang không tự tải lại theo tín hiệu đẩy (trang Dữ liệu): `catching` là các board đang `catching_up` trên màn.
 * Còn board chưa báo thì đọc `GET /api/projects/manage` mỗi vài giây; rỗng thì không hỏi. Board thôi chờ thì gọi `onChange` đúng một
 * lần và thôi hỏi về nó, kể cả khi nơi dùng đọc lại lỗi nên nó còn nằm trong `catching` (người dùng bấm "Thử lại").
 */
export function useCatchUpWatch(catching: readonly number[], onChange: (changes: readonly ScanChange[]) => void): void {
  const [reported, setReported] = useState<readonly number[]>([]);
  const watched = unreported(catching, reported);
  const { data } = useQuery({
    queryKey: scanWatchQueryKey(watched),
    queryFn: fetchScanRows,
    enabled: watched.length > 0,
    refetchInterval: SCAN_WATCH_MS,
    networkMode: "always",
    gcTime: 0,
  });
  const live = useRef({ watched, onChange });
  live.current = { watched, onChange };
  useEffect(() => {
    if (data === undefined) return;
    const changes = scanChanges(live.current.watched, data);
    if (changes.length === 0) return;
    setReported((before) => [...before, ...changes.map((c) => c.seq)]);
    live.current.onChange(changes);
  }, [data]);
  // Board đã rời khối chờ thì quên, để lần quét lại sau được theo dõi tiếp.
  const key = catching.join(",");
  useEffect(() => setReported((before) => stillReported(before, key === "" ? [] : key.split(",").map(Number))), [key]);
}
