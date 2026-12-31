import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import type { DayRead } from "../day/index.ts";
import { fetchTicketTitles, type DraftDayDto, type LogBatchPreviewDto } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { createTitleLoader, savedTicketKeys, uncheckedKeys } from "./ticket-titles.ts";

/**
 * Tiêu đề ticket của bảng nháp (201). Không phải query: mỗi lần hỏi là một lần đọc Jira, nên chỉ hỏi khi bản đã lưu đổi (mở ngày, lưu
 * xong) và khi bấm "Đọc lại"; đổi ngày hay rời trang thì huỷ. `base` = nháp đã lưu của ngày đang xem.
 */
export function useTicketTitles(input: { readonly date: string | null; readonly base: DraftDayDto | null; readonly logged: DayRead | undefined; readonly loggedFetching: boolean; readonly onNeedsReentry: () => void }) {
  const { date, base, logged, loggedFetching, onNeedsReentry } = input;
  const [loader] = useState(() => createTitleLoader(fetchTicketTitles));
  const snapshot = useSyncExternalStore(loader.subscribe, loader.get);
  const keys = useMemo(() => savedTicketKeys(base?.entries ?? []), [base]);

  // Đổi người hay loại Jira thì kết quả cũ không còn đúng.
  const username = useViewerName();
  const flavor = useJiraFlavor().data;
  const owner = useRef<{ readonly username: string | null; readonly flavor: typeof flavor }>({ username, flavor });
  useEffect(() => {
    const before = owner.current;
    owner.current = { username, flavor };
    if (before.username !== username || (before.flavor !== undefined && before.flavor !== flavor)) {
      loader.reset();
      void loader.ask(keys);
    }
  }, [username, flavor, loader, keys]);

  useEffect(() => () => loader.cancel(), [loader, date]);
  useEffect(() => {
    if (base !== null) void loader.ask(keys);
  }, [loader, base, keys]);
  useEffect(() => {
    if (logged?.kind === "ok") loader.seed(logged.day.worklogs.map((w) => ({ key: w.issueKey, summary: w.issueSummary })));
  }, [loader, logged]);

  // Token hỏng đúng giữa hai lần đọc: khối "Đã log" đang hiện dữ liệu thì đọc lại để thông báo hiện ra (một lần).
  const reread = useRef(false);
  useEffect(() => {
    if (!snapshot.needsReentry) reread.current = false;
    else if (!reread.current && logged?.kind === "ok" && !loggedFetching) {
      reread.current = true;
      onNeedsReentry();
    }
  }, [snapshot.needsReentry, logged, loggedFetching, onNeedsReentry]);

  const [status, setStatus] = useState("");
  return {
    snapshot,
    /** Câu cho trình đọc màn hình sau "Đọc lại". */
    status,
    retry: () => {
      setStatus("");
      void loader.retry(keys).then(() => setStatus(copy.board.title.retried(uncheckedKeys(loader.get(), keys).length)));
    },
    seedPreview: (preview: LogBatchPreviewDto) =>
      loader.seed([...preview.lines.flatMap((l) => (l.logTicket === null ? [] : [{ key: l.logTicket, summary: l.issueSummary }])), ...preview.tickets.map((t) => ({ key: t.ticket, summary: t.summary }))]),
    keys,
  };
}
