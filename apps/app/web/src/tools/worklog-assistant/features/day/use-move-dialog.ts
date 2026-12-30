import { useQueryClient } from "@tanstack/react-query";
import { createElement, useState } from "react";
import { worklogDayQueryKey, type DayRead, type MyWorklogDayDto, type MyWorklogDto } from "./api.ts";
import { MoveLoggedDialog, type MovedNote } from "./MoveLoggedDialog.tsx";
import { leftoverSentence } from "./move-logic.ts";
import { selectedOf } from "./selection.ts";
import { withoutWorklogs } from "./without-worklogs.ts";

interface Open {
  /** `?date=` lúc mở: khoá của bản đọc phải bỏ dòng đã chuyển. */
  readonly urlDate: string | undefined;
  readonly worklogs: readonly MyWorklogDto[];
  readonly from: string;
  readonly today: string;
}

interface UseMoveDialogOptions {
  readonly urlDate: string | undefined;
  /** Bản đọc đang hiện trên trang. */
  readonly day: MyWorklogDayDto | null;
  /** Đọc lại trang (query tắt nên phải gọi tay). */
  readonly reread: () => void;
  readonly onMoved: () => void;
}

const NONE: ReadonlySet<string> = new Set();

const focusAfterClose = (): void => {
  setTimeout(() => {
    // Không còn nút lẫn câu xanh: về "Soạn log".
    const back =
      document.querySelector<HTMLElement>('[data-testid="worklog-day-move-open"]') ??
      document.querySelector<HTMLElement>('[data-testid="worklog-day-moved-link"]') ??
      document.querySelector<HTMLElement>('[data-testid="worklog-day-chat-link"]');
    back?.focus();
  }, 0);
};

/**
 * Chọn dòng và hộp chuyển ngày của trang ngày (204). Đổi ngày thì xoá chọn và câu đã chuyển; đọc lại thì giữ theo id còn trong bảng.
 */
export function useMoveDialog({ urlDate, day, reread, onMoved }: UseMoveDialogOptions) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ readonly date: string | undefined; readonly ids: ReadonlySet<string>; readonly note: MovedNote | null }>({
    date: urlDate,
    ids: NONE,
    note: null,
  });
  // Đổi `?date=`: đặt lại ngay trong lúc render, không để một nhịp còn lựa chọn của ngày cũ.
  if (state.date !== urlDate) setState({ date: urlDate, ids: NONE, note: null });
  const current = state.date === urlDate ? state : { date: urlDate, ids: NONE, note: null };
  const [opened, setOpened] = useState<Open | null>(null);

  const selected = day === null ? [] : selectedOf(day.worklogs, current.ids);

  const open = () => {
    if (day === null || selected.length === 0) return;
    setState((s) => ({ ...s, note: null }));
    setOpened({ urlDate, worklogs: selected, from: day.date, today: day.today });
  };

  const dialog =
    opened === null
      ? null
      : createElement(MoveLoggedDialog, {
          worklogs: opened.worklogs,
          from: opened.from,
          today: opened.today,
          onMovedIds: (movedIds) => {
            // Giá trị lấy từ response của lệnh chuyển; `onSettled` vẫn đọc lại Jira sau đó.
            queryClient.setQueryData<DayRead>(worklogDayQueryKey(opened.urlDate), (read) => withoutWorklogs(read, movedIds));
            setState((s) => ({ ...s, ids: new Set([...s.ids].filter((id) => !movedIds.includes(id))) }));
          },
          onSettled: () => {
            reread();
            onMoved();
          },
          onClose: (note, left) => {
            setOpened(null);
            if (note !== null) setState((s) => ({ ...s, note }));
            if (!left) focusAfterClose();
          },
        });

  return {
    selection: current.ids,
    selecting: selected.length > 0,
    note: current.note,
    /** "Còn N worklog …" theo những dòng đang thấy và đang chọn. */
    left: current.note === null ? null : leftoverSentence(current.note.left, selected.map((w) => w.id)),
    select: (ids: ReadonlySet<string>) => setState((s) => ({ ...s, ids })),
    open,
    dialog,
  };
}
