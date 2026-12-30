import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCheck, IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import {
  BannerFrame,
  currentNotifyPermission,
  readStored,
  showReminderNotification,
  useWorklogReminder,
  WorklogReminderBanner,
  worklogReminderQueryKey,
  writeStored,
} from "../reminder/index.ts";
import { autoLogBannerOf, notifyPlanOf, type AutoLogBannerView } from "./banner-view.ts";
import { postDismissResults } from "./result-api.ts";
import { resultCopy } from "./result-copy.ts";
import { dismissResults, useHiddenResults, visibleResults } from "./result-dismissals.ts";
import { requestUndo } from "./undo-request.ts";

const NOTIFIED_KEY = "worklog-auto-log-notified";
const TARGETS = { day: "/worklog-assistant/day", chat: "/worklog-assistant/chat", connection: "/worklog-assistant" } as const;

/**
 * `ToolDefinition.banner` của Worklog Assistant: banner kết quả tự log (206) thế chỗ banner nhắc (092) khi có kết quả chưa đóng, và gộp
 * câu nhắc vào trong. Không có kết quả thì là banner nhắc như cũ.
 */
export function WorklogBanner() {
  const { data, dataUpdatedAt } = useWorklogReminder();
  const hidden = useHiddenResults();
  const client = useQueryClient();
  const view = autoLogBannerOf(visibleResults(data?.autoLogResults ?? [], hidden, dataUpdatedAt));

  // Thông báo trình duyệt: mỗi kết quả một lần; nhớ trước khi tạo để tab khác và lần tải lại không gửi nữa.
  const key = view?.ids.join(",");
  useEffect(() => {
    if (view === null) return;
    const { fresh, next } = notifyPlanOf(view.ids, readStored(NOTIFIED_KEY));
    if (fresh.length === 0 || currentNotifyPermission() !== "granted") return;
    writeStored(NOTIFIED_KEY, next);
    showReminderNotification({ key: view.text, title: resultCopy.banner.notifyTitle, body: view.text, tag: `worklog-auto-log-${fresh.join("-")}` });
  }, [key, dataUpdatedAt]);

  if (view === null) return <WorklogReminderBanner />;
  const dismiss = (): void =>
    void dismissResults(view.ids, postDismissResults).then((ok) => {
      if (ok) void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
    });
  return <WorklogReminderBanner takeover={(reminder) => <ResultBanner view={view} reminder={reminder} onDismiss={dismiss} />} />;
}

interface ResultBannerProps {
  readonly view: AutoLogBannerView;
  /** Trùng giờ nhắc: đóng banner thì đóng luôn mốc nhắc. */
  readonly reminder: { readonly close: () => void } | null;
  readonly onDismiss: () => void;
}

function ResultBanner({ view, reminder, onDismiss }: ResultBannerProps) {
  const t = resultCopy.banner;
  const { to, date, label } = view.link;
  const close = (): void => {
    reminder?.close();
    onDismiss();
    // Focus không rơi về body.
    document.querySelector<HTMLElement>("main h1")?.focus();
  };
  return (
    <BannerFrame
      tone={view.tone}
      testId="worklog-auto-log-banner"
      data-outcome={view.outcome}
      label={t.region}
      icon={view.tone === "ok" ? <IconCheck size={16} /> : <IconWarn size={16} />}
      message={
        <>
          {view.text}
          {reminder === null ? null : <span data-testid="worklog-reminder-banner-merged">. {t.remindNow}</span>}
        </>
      }
    >
      <Link to={TARGETS[to]} search={to === "connection" ? {} : { date }} className="t-ui" data-testid="worklog-auto-log-banner-link" onClick={onDismiss}>
        {label}
      </Link>
      {view.undoDate === undefined ? null : (
        <Link
          to={TARGETS.day}
          search={{ date: view.undoDate }}
          className="t-ui"
          data-testid="worklog-auto-log-banner-undo"
          onClick={(e) => {
            // Mở ở tab khác thì tab này không mở hộp.
            if (!e.ctrlKey && !e.metaKey && !e.shiftKey) requestUndo(view.undoDate!);
            onDismiss();
          }}
        >
          {t.undo}
        </Link>
      )}
      <IconButton label={t.close} data-testid="worklog-auto-log-banner-close" onClick={close}>
        <IconX />
      </IconButton>
    </BannerFrame>
  );
}
