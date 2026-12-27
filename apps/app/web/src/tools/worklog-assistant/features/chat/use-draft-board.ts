import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer, useState } from "react";
import { fetchWorklogDay, pendingDraftsQueryKey, type DayRead } from "../day/index.ts";
import { draftDayQueryKey, fetchDraftDay, saveDraftDay, type DraftDayPayload, type DraftDayRead, type SaveDraftOutcome } from "./api.ts";
import { boardReducer, initialBoard, isDirty, payloadOf, sameDay } from "./board-logic.ts";

/**
 * Nháp một ngày (`GET /drafts`, `PUT /drafts/:date`, 095 D-11, D-12). Query **bật** (đọc DB, không gọi hệ ngoài): tải lại khi focus, sau lượt
 * chat (`invalidateQueries` các `changedDates`); kết quả mới chỉ dựng lại form khi form **sạch** (`sameDay` khác, không bẩn). Form bẩn giữ
 * nguyên và lưu gửi `baseVersion` của bản làm gốc (`409 version_conflict` → Notice + "Tải bản mới nhất").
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
  const [state, dispatch] = useReducer(boardReducer, initialBoard);
  const [reloading, setReloading] = useState(false);
  const read = query.data;
  const current = date !== null && state.date === date && state.base !== null;
  const dirty = current && isDirty(state);

  useEffect(() => {
    if (read?.kind !== "ok" || read.day.date !== date) return;
    if (state.date !== date || (!isDirty(state) && !sameDay(state.base, read.day))) dispatch({ type: "reset", day: read.day });
  }, [read, date, state]);

  const save = useMutation<SaveDraftOutcome, Error, { readonly date: string; readonly payload: DraftDayPayload }>({
    mutationFn: ({ date: day, payload }) => saveDraftDay(day, payload),
    onSuccess: (outcome, { date: day }) => {
      switch (outcome.kind) {
        case "ok": {
          // Response của PUT là bản mới nhất: đặt vào query trước để lần so `sameDay` không dựng lại form.
          const fresh: DraftDayRead = { kind: "ok", day: outcome.day };
          client.setQueryData<DraftDayRead>(draftDayQueryKey(day), fresh);
          void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
          dispatch({ type: "saved", changed: outcome.changed, day: outcome.day });
          break;
        }
        case "invalid_draft":
          dispatch({ type: "invalid", issues: outcome.issues });
          break;
        case "version_conflict":
          dispatch({ type: "conflict", version: outcome.version });
          break;
        case "batch_in_progress":
          dispatch({ type: "save_error", code: "batch_in_progress" });
          break;
        default:
          dispatch({ type: "save_error", code: "app_error" });
      }
    },
    onError: () => dispatch({ type: "save_error", code: "app_error" }),
  });

  return {
    read,
    /** Form của ngày đang xem; `null` khi chưa có (đang tải, lỗi, đổi ngày). */
    state: current ? state : null,
    dirty,
    saving: save.isPending,
    reloading,
    edit: (key: string, field: "ticket" | "ref" | "duration" | "description", value: string) => dispatch({ type: "edit", key, field, value }),
    blurDuration: (key: string) => dispatch({ type: "blur", key }),
    add: () => dispatch({ type: "add" }),
    remove: (key: string) => dispatch({ type: "remove", key }),
    discard: () => dispatch({ type: "discard" }),
    undoDiscard: () => dispatch({ type: "undo_discard" }),
    submit: () => {
      if (!current || date === null) return;
      const payload = payloadOf(state);
      if (payload === null) dispatch({ type: "attempt" });
      else save.mutate({ date, payload });
    },
    /** "Tải bản mới nhất" (sau 409): đọc lại và dựng lại form, bỏ thay đổi chưa lưu. */
    reload: async () => {
      setReloading(true);
      try {
        const r = await query.refetch();
        if (r.data?.kind === "ok") dispatch({ type: "reset", day: r.data.day });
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
  useEffect(() => {
    if (date !== null) void refetch();
  }, [refetch, date]);
  return { read: query.data, fetching: query.isFetching, retry: () => void refetch() };
}
