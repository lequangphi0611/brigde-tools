import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { appRunOf, fetchAutoLogPreview } from "../auto-log/index.ts";
import { fetchWorklogDay, pendingDraftsQueryKey, readAfterCurrent, type DayRead } from "../day/index.ts";
import { draftDayQueryKey, fetchDraftDay, saveDraftDay, type DraftDayRead } from "./api.ts";
import { createDraftSession, hasUnsaved } from "./draft-session.ts";

/**
 * Nháp một ngày (`GET /drafts`, `PUT /drafts/:date`, 095 D-11, D-12; 201 D-8). Query **bật** (đọc DB, không gọi hệ ngoài): tải lại khi focus,
 * sau lượt chat (`invalidateQueries` các `changedDates`); kết quả mới chỉ dựng lại form khi không còn gì chưa lưu (`adopt`). Ghi đi qua bộ
 * điều phối `draft-session.ts` (không `useMutation`: thứ tự các lần gửi quyết ở đó); `PUT` 200 thì đặt response vào cache.
 */
export function useDraftBoard(date: string | null) {
  const client = useQueryClient();
  const query = useQuery<DraftDayRead>({
    queryKey: draftDayQueryKey(date ?? ""),
    queryFn: ({ signal }) => fetchDraftDay(date ?? "", signal),
    enabled: date !== null,
    gcTime: 0,
    retry: false,
  });
  const [session] = useState(() =>
    createDraftSession({
      put: saveDraftDay,
      read: async (day, signal) => {
        const r = await fetchDraftDay(day, signal);
        return r.kind === "ok" ? r.day : null;
      },
      appRun: async (day, signal) => {
        const preview = await fetchAutoLogPreview(day, "none", signal);
        return preview === null ? null : appRunOf(preview);
      },
      onSaved: (day, saved) => {
        // Bản đọc đang bay có thể cũ hơn bản vừa lưu: huỷ rồi đặt response vào cache.
        void client.cancelQueries({ queryKey: draftDayQueryKey(day), exact: true });
        const fresh: DraftDayRead = { kind: "ok", day: saved };
        client.setQueryData<DraftDayRead>(draftDayQueryKey(day), fresh);
        void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
      },
    }),
  );
  const state = useSyncExternalStore(session.subscribe, session.get);
  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);
  const [reloading, setReloading] = useState(false);
  const read = query.data;
  const current = date !== null && state.board.date === date && state.board.base !== null;
  const dirty = current && hasUnsaved(state);

  useEffect(() => {
    if (read?.kind === "ok" && read.day.date === date) session.adopt(read.day);
  }, [read, date, dirty, state.saving, session]);

  return {
    read,
    session,
    /** Form của ngày đang xem; `null` khi chưa có (đang tải, lỗi, đổi ngày). */
    state: current ? state : null,
    dirty,
    reloading,
    /** "Tải bản mới nhất" (sau 409): đọc lại và dựng lại form, bỏ thay đổi chưa lưu. */
    reload: async () => {
      setReloading(true);
      try {
        const r = await query.refetch();
        if (r.data?.kind === "ok") session.reload(r.data.day);
      } finally {
        setReloading(false);
      }
    },
    retry: () => void query.refetch(),
    fetching: query.isFetching,
    isError: query.isError,
  };
}

/**
 * Đã log của ngày trên bảng (`GET /worklogs`, 090). Như trang ngày: mỗi lần là một lần đọc Jira, nên query **tắt** (`enabled: false`,
 * `gcTime: 0`) và đọc đúng một lần mỗi khi mở trang hoặc đổi ngày (+ "Thử lại"); không đọc lại khi focus, sau lượt chat hay lưu nháp.
 */
export function useBoardLogged(date: string | null) {
  const query = useQuery<DayRead>({
    queryKey: ["worklog-assistant", "chat-logged", date ?? ""],
    queryFn: ({ signal }) => fetchWorklogDay(date ?? undefined, signal),
    enabled: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const { refetch } = query;
  const client = useQueryClient();
  /** Jira vừa đổi từ bên ngoài bảng (hoàn tác, 207): đọc một lần bắt đầu sau lúc gọi. */
  const rereadAfter = useCallback(
    () => void readAfterCurrent(refetch, () => client.isFetching({ queryKey: ["worklog-assistant", "chat-logged", date ?? ""], exact: true }) > 0),
    [refetch, client, date],
  );
  useEffect(() => {
    if (date !== null) void refetch();
  }, [refetch, date]);
  return { read: query.data, fetching: query.isFetching, retry: () => void refetch(), rereadAfter };
}
