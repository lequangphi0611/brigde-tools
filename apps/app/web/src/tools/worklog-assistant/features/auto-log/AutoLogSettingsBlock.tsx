import { useLocation } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Switch } from "../../../../shared/ui/Switch.tsx";
import { LeaveGuard } from "../../shared/LeaveGuard.tsx";
import { shortDate } from "../day/index.ts";
import { useWorklogReminder } from "../reminder/index.ts";
import type { AutoLogScheduleDto, ScheduleChange } from "./api.ts";
import { copy } from "./auto-log-copy.ts";
import { focusStaysIn } from "./focus.ts";
import styles from "./AutoLog.module.css";
import { ScheduleForm } from "./ScheduleForm.tsx";
import { changeOfForm, formOf, reminderWarnings, sameForm, settingsStateOf, summaryText, type ScheduleForm as Form } from "./schedule-logic.ts";
import { shortWhen } from "./time-logic.ts";
import { useAutoLogSchedule, useSaveAutoLogSchedule } from "./use-auto-log.ts";

/** Ai bấm: quyết câu lỗi và giá trị công tắc đang hiện trong lúc chờ. */
type Sent = "enable" | "disable" | "save";

/**
 * Khối "Tự log lên Jira" ở `/worklog-assistant` (205), sau "Nhắc log work". Lưu bằng nút vì đây là lời đồng ý ghi Jira: "Bật tự log" và
 * gạt công tắc gửi `enabled: true` với đúng giờ đang hiện ngay dưới lời đồng ý; "Lưu" không bao giờ gửi `enabled`.
 */
export function AutoLogSettingsBlock() {
  const query = useAutoLogSchedule();
  const reminder = useWorklogReminder();
  const save = useSaveAutoLogSchedule();
  /** Form người dùng đã đụng vào ("first") hoặc đang sửa; `null` = hiện theo server. */
  const [draft, setDraft] = useState<Form | null>(null);
  const [sent, setSent] = useState<Sent>("save");
  const headingId = useId();
  const blockRef = useRef<HTMLDivElement>(null);
  const data = query.data;
  // Nút Sửa, Lưu, Huỷ, Bật (lần đầu) biến mất khi bấm: focus sang chỗ kế tiếp, không rơi về body.
  const [focusNext, setFocusNext] = useState<"day" | "edit" | null>(null);
  useEffect(() => {
    if (focusNext === null) return;
    const target = blockRef.current?.querySelector<HTMLElement>(`[data-testid="worklog-auto-log-${focusNext}"]`);
    if (target === null || target === undefined) return;
    if (focusStaysIn(blockRef.current)) target.focus();
    setFocusNext(null);
  });
  const state = settingsStateOf(data, query.isError, draft !== null);
  const failed = save.data === null;

  // "Đổi giờ" ở bảng nháp dẫn tới đúng khối này; khối phía trên đọc xong có thể đẩy nó xuống, nên cuộn khi đã có dữ liệu.
  const hash = useLocation({ select: (l) => l.hash });
  const loaded = data !== undefined;
  useEffect(() => {
    if (hash === "tu-log" && loaded) blockRef.current?.scrollIntoView({ block: "nearest" });
  }, [hash, loaded]);

  const send = (kind: Sent, change: ScheduleChange) => {
    if (save.isPending) return;
    setSent(kind);
    const first = state === "first";
    // Tắt thì giữ form đang sửa dở.
    save.mutate(change, {
      onSuccess: (saved) => {
        if (saved === null || kind === "disable") return;
        setDraft(null);
        if (kind === "save" || first) setFocusNext("edit");
      },
    });
  };

  const saved = data === undefined ? null : formOf(data.days, data.thresholdMinutes);
  const form = draft ?? saved;
  const change = form === null ? null : changeOfForm(form);
  const dirty = draft !== null && saved !== null && !sameForm(draft, saved);

  return (
    <div ref={blockRef} id="tu-log" className={styles.block} data-testid="worklog-auto-log-settings" data-state={state}>
      <div className={styles.split}>
        <h2 id={headingId} className="t-title-section">
          {copy.title}
        </h2>
        {data !== undefined && (data.enabled || data.everEnabled) ? (
          <Toggle
            enabled={save.isPending && sent !== "save" ? sent === "enable" : data.enabled}
            saving={save.isPending && sent !== "save"}
            // Bật cần kết nối và một bộ giờ gửi được; tắt thì luôn được.
            disabled={save.isPending || (!data.enabled && (data.connection !== "connected" || change === null))}
            onToggle={(on) => {
              if (!on) send("disable", { enabled: false });
              else if (change !== null) send("enable", { enabled: true, ...change });
            }}
          />
        ) : null}
      </div>
      {data === undefined || form === null ? (
        state === "load_error" ? (
          <div className={styles.lead}>
            <p className={styles.bad} role="alert" data-testid="worklog-auto-log-load-error">
              {copy.loadError}
            </p>
            <Button variant="ghost" flush="end" data-testid="worklog-auto-log-retry" onClick={() => void query.refetch()}>
              {copy.reload}
            </Button>
          </div>
        ) : (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true">
            {copy.loading}
          </p>
        )
      ) : (
        <Body
          data={data}
          state={state}
          form={form}
          editing={draft !== null}
          onForm={setDraft}
          onEdit={(next) => {
            setDraft(next);
            setFocusNext("day");
          }}
          warnings={reminderWarnings(form, reminder.data?.times ?? [])}
        >
          {failed ? (
            <p className={`${styles.bad} t-meta`} role="alert" data-testid="worklog-auto-log-save-error">
              {sent === "disable" ? copy.disableFailed : sent === "enable" ? copy.enableFailed : copy.saveError}
            </p>
          ) : null}
          {state === "first" ? (
            <div>
              <Button
                variant="primary"
                data-testid="worklog-auto-log-on"
                disabled={save.isPending || change === null}
                aria-busy={save.isPending}
                onClick={() => change !== null && send("enable", { enabled: true, ...change })}
              >
                {failed ? copy.retry : copy.on}
              </Button>
            </div>
          ) : draft !== null && state !== "not_connected" ? (
            <div className={styles.acts}>
              <Button variant="primary" data-testid="worklog-auto-log-save" disabled={save.isPending || change === null} aria-busy={save.isPending} onClick={() => change !== null && send("save", change)}>
                {copy.settings.save}
              </Button>
              <Button
                variant="secondary"
                data-testid="worklog-auto-log-cancel"
                disabled={save.isPending}
                onClick={() => {
                  setDraft(null);
                  save.reset();
                  setFocusNext("edit");
                }}
              >
                {copy.settings.cancel}
              </Button>
            </div>
          ) : null}
        </Body>
      )}
      <LeaveGuard dirty={dirty} />
    </div>
  );
}

function Toggle({ enabled, saving, disabled, onToggle }: { readonly enabled: boolean; readonly saving: boolean; readonly disabled: boolean; readonly onToggle: (on: boolean) => void }) {
  return (
    <label className={styles.acts}>
      <span className="t-ui" role="status">
        {saving ? copy.settings.switchSaving : enabled ? copy.settings.switchOn : copy.settings.switchOff}
      </span>
      <Switch checked={enabled} disabled={disabled} aria-label={copy.title} data-testid="worklog-auto-log-switch" onChange={(e) => onToggle(e.target.checked)} />
    </label>
  );
}

interface BodyProps {
  readonly data: AutoLogScheduleDto;
  readonly state: ReturnType<typeof settingsStateOf>;
  readonly form: Form;
  readonly editing: boolean;
  readonly onForm: (form: Form) => void;
  readonly onEdit: (form: Form) => void;
  readonly warnings: readonly string[];
  /** Lỗi lưu và hàng nút của form. */
  readonly children: React.ReactNode;
}

function Body({ data, state, form, editing, onForm, onEdit, warnings, children }: BodyProps) {
  const t = copy.settings;
  const connected = data.connection === "connected";
  const consent = (
    <p className={`${styles.consent} t-meta`} data-testid="worklog-auto-log-consent">
      {copy.consent}
    </p>
  );
  const toToken = (label: string) => (
    <Button variant="ghost" flush="end" data-testid="worklog-auto-log-connect-link" onClick={goToToken}>
      {label}
    </Button>
  );
  if (state === "first") {
    return (
      <>
        <ScheduleForm form={form} onChange={onForm} warnings={warnings} />
        {consent}
        {children}
      </>
    );
  }
  const summary =
    data.everEnabled || data.enabled ? (
      <div className={styles.lead}>
        <p data-testid="worklog-auto-log-summary">{summaryText(data)}</p>
        <Button variant="ghost" flush="end" data-testid="worklog-auto-log-edit" onClick={() => onEdit(formOf(data.days, data.thresholdMinutes))}>
          {t.edit}
        </Button>
      </div>
    ) : null;
  if (state === "not_connected") {
    return (
      <>
        <div className={styles.lead}>
          <p className={styles.muted}>{t.notConnected}</p>
          {toToken(t.toToken)}
        </div>
        {data.everEnabled ? <p data-testid="worklog-auto-log-summary">{summaryText(data)}</p> : null}
      </>
    );
  }
  return (
    <>
      {editing ? <ScheduleForm form={form} onChange={onForm} warnings={warnings} /> : summary}
      {data.enabled ? null : consent}
      {!connected ? (
        <div className={styles.lead}>
          <p className={styles.warn}>{t.paused}</p>
          {toToken(t.reconnect)}
        </div>
      ) : null}
      {state === "on" && data.next !== null ? (
        <p className={`${styles.muted} t-meta`} data-testid="worklog-auto-log-next">
          {t.next(shortWhen(data.next.at, data.today), data.next.dates.map(shortDate).join(", "))}
        </p>
      ) : null}
      {children}
    </>
  );
}

/** Ô token ở khối "Kết nối Jira của bạn" cùng trang. */
function goToToken() {
  const input = document.querySelector<HTMLElement>('[data-testid="worklog-jira-token-input"], [data-testid="worklog-jira-api-token-input"]');
  const target = input ?? document.querySelector<HTMLElement>('[data-testid="worklog-jira-connection"]');
  target?.scrollIntoView({ block: "center" });
  input?.focus({ preventScroll: true });
}
