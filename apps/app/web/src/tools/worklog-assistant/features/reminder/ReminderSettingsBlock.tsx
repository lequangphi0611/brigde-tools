import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconBell, IconPlus, IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { SaveTimesOutcome } from "./api.ts";
import { currentNotifyPermission, requestNotifyPermission } from "./browser-notification.ts";
import { copy } from "./reminder-copy.ts";
import {
  canAddTime,
  MAX_REMINDER_TIMES,
  saveErrorText,
  settingsStateOf,
  timesWith,
  timesWithout,
  type NotifyPermission,
  type SaveTimesError,
} from "./reminder-logic.ts";
import { useSaveReminderTimes, useWorklogReminder } from "./use-worklog-reminder.ts";
import styles from "./ReminderSettingsBlock.module.css";

type Action = { readonly kind: "add"; readonly time: string } | { readonly kind: "remove"; readonly time: string };

/**
 * Khối "Nhắc log work" (092 UI) trên trang Kết nối Jira (đã đặt địa chỉ Jira, mọi trạng thái kết nối): giờ nhắc của chính người dùng
 * (Thêm giờ / X lưu ngay cả danh sách bằng `PUT /reminder/times`, không có nút Lưu riêng; trùng giờ để server báo) và thông báo trình duyệt
 * (xin quyền chỉ khi bấm nút). Không gọi Jira.
 */
export function ReminderSettingsBlock() {
  const reminder = useWorklogReminder();
  const [input, setInput] = useState("");
  const [error, setError] = useState<{ readonly code: SaveTimesError; readonly addedTime: string | null } | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const actionRef = useRef<Action | null>(null);
  const [permission, setPermission] = useState<NotifyPermission>(currentNotifyPermission);
  const [requesting, setRequesting] = useState(false);

  const listId = useId();
  const inputId = useId();
  const tzId = useId();

  const save = useSaveReminderTimes((outcome: SaveTimesOutcome) => {
    const done = actionRef.current;
    if (outcome.ok) {
      setError(null);
      setSavedNote(true);
      if (done?.kind === "add") setInput("");
    } else {
      setError({ code: outcome.error, addedTime: done?.kind === "add" ? done.time : null });
    }
    actionRef.current = null;
    setAction(null);
  });

  const data = reminder.data;
  const times = data?.times ?? [];
  const saving = save.isPending;
  const full = times.length >= MAX_REMINDER_TIMES;
  const state = settingsStateOf({ hasData: data !== undefined, loadFailed: reminder.isError, saving, error: error !== null });

  const run = (next: Action, list: readonly string[]): void => {
    actionRef.current = next;
    setAction(next);
    setSavedNote(false);
    save.mutate(list);
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!canAddTime(input, times.length, saving)) return;
    run({ kind: "add", time: input }, timesWith(times, input));
  };

  const enableNotify = (): void => {
    if (requesting) return;
    setRequesting(true);
    void requestNotifyPermission().then((p) => {
      setPermission(p);
      setRequesting(false);
    });
  };

  const invalid = error?.code === "invalid_time" || error?.code === "duplicate_time";

  return (
    // `div`, không `section` có tên: banner đã là vùng (region) "Nhắc log work"; hai vùng trùng tên làm trình đọc màn hình và e2e lẫn.
    <div className={styles.block} data-testid="worklog-reminder-settings" data-state={state}>
      <h2 className={`${styles.heading} t-title-section`}>{copy.title}</h2>
      {state === "loading" ? (
        <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-reminder-loading">{copy.loading}</p>
      ) : state === "load_error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="worklog-reminder-load-error"
          title={copy.loadErrorTitle}
          actions={<Button variant="secondary" data-testid="worklog-reminder-retry" onClick={() => void reminder.refetch()}>{copy.retry}</Button>}
        >
          <p>{copy.loadErrorBody}</p>
        </Notice>
      ) : (
        <>
          <p className={`${styles.muted} t-meta`}>{copy.desc}</p>
          <h3 id={listId} className={`${styles.subheading} t-label`}>{copy.listTitle}</h3>
          {times.length === 0 ? (
            <p className={`${styles.muted} t-meta`} data-testid="worklog-reminder-empty">{copy.empty}</p>
          ) : (
            <ul className={styles.chips} aria-labelledby={listId}>
              {times.map((t) => (
                <li key={t} className={styles.chip} data-testid="worklog-reminder-time" data-time={t}>
                  <span className={styles.chipTime}>{t}</span>
                  <IconButton
                    label={copy.removeLabel(t)}
                    data-testid="worklog-reminder-time-remove"
                    busy={action?.kind === "remove" && action.time === t}
                    disabled={saving}
                    onClick={() => {
                      if (!saving) run({ kind: "remove", time: t }, timesWithout(times, t));
                    }}
                  >
                    <IconX />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          <form className={styles.form} onSubmit={submit}>
            <div className={styles.field}>
              <label htmlFor={inputId} className="t-label">{copy.inputLabel}</label>
              <input
                id={inputId}
                className={styles.input}
                type="time"
                step={60}
                data-testid="worklog-reminder-time-input"
                value={input}
                disabled={saving || full}
                aria-describedby={tzId}
                aria-invalid={invalid ? "true" : undefined}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (error !== null) setError(null);
                }}
              />
            </div>
            <Button
              variant="secondary"
              type="submit"
              data-testid="worklog-reminder-time-add"
              disabled={!canAddTime(input, times.length, saving)}
              aria-busy={action?.kind === "add" ? "true" : undefined}
            >
              <IconPlus />
              {copy.add}
            </Button>
          </form>
          <p id={tzId} className={`${styles.muted} t-meta`} data-testid="worklog-reminder-tz-note">{copy.tzNote}</p>
          {full ? <p className={`${styles.muted} t-meta`} data-testid="worklog-reminder-full">{copy.full}</p> : null}
          {error !== null ? (
            <p className={`${styles.error} t-meta`} role="alert" data-testid="worklog-reminder-error" data-error={error.code}>
              <IconWarn />
              <span>{saveErrorText(error.code, error.addedTime)}</span>
            </p>
          ) : null}
          <div role="status" className={styles.feedback}>
            {savedNote ? <p className={`${styles.ok} t-meta`} data-testid="worklog-reminder-saved-note">{copy.saved}</p> : null}
          </div>
          <div className={styles.notify} data-testid="worklog-reminder-notify" data-permission={permission}>
            <h3 className={`${styles.subheading} t-label`}>{copy.notify.title}</h3>
            {permission === "granted" || permission === "denied" ? (
              <div className={styles.notifyState}>
                <StatusBadge tone={permission === "granted" ? "ok" : "neutral"} data-testid="worklog-reminder-notify-state">
                  {permission === "granted" ? copy.notify.grantedLabel : copy.notify.deniedLabel}
                </StatusBadge>
                <p className={`${styles.muted} t-meta`}>{permission === "granted" ? copy.notify.granted : copy.notify.denied}</p>
              </div>
            ) : (
              <p className={`${styles.muted} t-meta`}>{copy.notify[permission]}</p>
            )}
            {permission === "default" ? (
              <div>
                <Button
                  variant="secondary"
                  data-testid="worklog-reminder-notify-enable"
                  disabled={requesting}
                  aria-busy={requesting ? "true" : undefined}
                  onClick={enableNotify}
                >
                  <IconBell />
                  {copy.notify.enable}
                </Button>
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
