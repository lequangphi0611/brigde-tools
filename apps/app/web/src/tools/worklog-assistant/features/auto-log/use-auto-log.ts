import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { autoLogScheduleQueryKey, fetchAutoLogPreview, loadAutoLogSchedule, putAutoLogSchedule, type AutoLogScheduleDto, type ScheduleChange } from "./api.ts";
import { createPreviewSession } from "./preview-session.ts";

/** Lịch của người đang đăng nhập (`GET /auto-log/schedule`, chỉ đọc DB): bật, tải lại theo chủ đề `worklog-assistant.reminder`. */
export function useAutoLogSchedule() {
  return useQuery<AutoLogScheduleDto>({
    queryKey: autoLogScheduleQueryKey,
    queryFn: async ({ signal }) => {
      const r = await loadAutoLogSchedule(signal);
      if (r.kind !== "ok" || r.data === null) throw new Error("load failed");
      return r.data;
    },
    gcTime: 0,
    retry: false,
  });
}

/** `PUT /auto-log/schedule`. `data === null` = chưa lưu được; lưu được thì đặt response vào cache. */
export function useSaveAutoLogSchedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: ScheduleChange) => putAutoLogSchedule(change),
    networkMode: "always",
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey: autoLogScheduleQueryKey });
      if (saved !== null) client.setQueryData<AutoLogScheduleDto>(autoLogScheduleQueryKey, saved);
      else void client.invalidateQueries({ queryKey: autoLogScheduleQueryKey });
    },
  });
}

/**
 * Nhìn trước của ngày trên bảng nháp; thứ tự gọi ở `preview-session.ts`. `settled`: title ticket và worklog của ngày đã đọc xong.
 * `stamp`: lần lịch đổi gần nhất (mọi ghi của người này phát tín hiệu làm lịch tải lại).
 */
export function useAutoLogPreview(input: { readonly date: string | null; readonly version: number | null; readonly settled: boolean; readonly stamp: number }) {
  const { date, version, settled, stamp } = input;
  const [session] = useState(() => createPreviewSession(fetchAutoLogPreview));
  const snapshot = useSyncExternalStore(session.subscribe, session.get);
  useEffect(() => {
    if (date === null) return;
    session.open(date);
    return () => session.close();
  }, [session, date]);
  useEffect(() => session.setSettled(settled), [session, date, settled]);
  useEffect(() => {
    if (version !== null) session.draft(version);
  }, [session, date, version]);
  const seen = useRef(stamp);
  useEffect(() => {
    const before = seen.current;
    seen.current = stamp;
    // Lần tải đầu của lịch không phải thay đổi.
    if (before !== 0 && before !== stamp) session.signal();
  }, [session, stamp]);
  return { snapshot, session };
}
