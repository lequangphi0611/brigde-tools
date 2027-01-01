import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { ResultLine } from "../../../shared/ui/ResultLine.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { scanTimeOnDay } from "../../../tools/translator/shared/board-scan.ts";
import { NumberField } from "../NumberField.tsx";
import ops from "../Operations.module.css";
import styles from "./Cleanup.module.css";
import type { CleanupViewDto } from "./cleanup-api.ts";
import { cleanupCopy as copy } from "./cleanup-copy.ts";
import { checkDays, countText, dialogKind, runView, savedText, stateView, type DialogKind, type Saved } from "./cleanup-logic.ts";
import { CleanupDialog } from "./CleanupDialog.tsx";
import { dataCopy } from "./data-copy.ts";
import { useCleanup } from "./use-cleanup.ts";

interface OpenDialog {
  readonly kind: DialogKind;
  readonly days: number;
  readonly from: number | null;
}

/** Khối "Tự dọn dữ liệu cũ" ở trang Dữ liệu (230). */
export function CleanupBlock() {
  const { query, save } = useCleanup();
  const { data, isError, refetch } = query;
  /** `null`: chưa gõ gì, ô theo số đang dùng. Đã gõ thì tải lại nền không đè. */
  const [typed, setTyped] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [sending, setSending] = useState<"raise" | "off" | null>(null);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [focus, setFocus] = useState<"heading" | "opener" | null>(null);
  const inFlight = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Sau khi hộp đã đóng: lúc hộp còn mở, phần còn lại của trang là inert.
  useEffect(() => {
    if (focus === null || dialog !== null) return;
    (focus === "opener" && opener.current?.isConnected === true ? opener.current : heading.current)?.focus();
    setFocus(null);
  }, [focus, dialog]);

  const clear = (): void => {
    setResult(null);
    setFailed(false);
    setDaysError(null);
  };
  const open = (next: OpenDialog, from: HTMLElement | null): void => {
    opener.current = from;
    setDialog(next);
  };
  const done = (saved: Saved, days: number): void => {
    // Số gõ tiếp trong lúc đang gửi thì giữ lại.
    setTyped((now) => (saved === "raise" && now !== null && Number(now) !== days ? now : null));
    setFailed(false);
    setResult(savedText(saved, days));
  };

  /** Ghi không qua hộp: tăng số ngày, hoặc tắt. */
  const send = async (what: "raise" | "off", days: number, from: HTMLElement | null): Promise<void> => {
    if (inFlight.current) return;
    inFlight.current = true;
    clear();
    setSending(what);
    try {
      const saved = await save(what === "off" ? { enabled: false } : { enabled: true, afterDays: days });
      if (saved.kind === "saved") {
        done(what, days);
        if (what === "off") setFocus("heading");
        return;
      }
      // Admin khác vừa đổi luật: số đang hiện đã cũ, đọc lại rồi mới biết cần hộp nào.
      const fresh = (await refetch()).data;
      const kind = fresh === undefined ? null : dialogKind(fresh.rule?.afterDays ?? null, days);
      if (kind === null) setFailed(true);
      else open({ kind, days, from: fresh!.rule?.afterDays ?? null }, from);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setSending(null);
    }
  };

  const submit = (view: CleanupViewDto, value: string, e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    if (inFlight.current) return;
    const from = (e.nativeEvent as SubmitEvent).submitter;
    const current = view.rule?.afterDays ?? null;
    const check = checkDays(value, current, view.days);
    clear();
    if (check.kind === "error") {
      setDaysError(check.text);
      input.current?.focus();
      return;
    }
    const kind = dialogKind(current, check.days);
    if (kind === null) void send("raise", check.days, from);
    else open({ kind, days: check.days, from: current }, from);
  };

  return (
    <section className={ops.section} aria-labelledby="data-cleanup-heading" data-testid="data-cleanup">
      <h2 id="data-cleanup-heading" ref={heading} tabIndex={-1} className="t-title-section">
        {copy.title}
      </h2>
      {data === undefined ? (
        isError ? (
          <Notice variant="error" role="alert" flush testId="data-cleanup-error" title={copy.errorTitle} actions={<Button data-testid="data-cleanup-retry" onClick={() => void refetch()}>{copy.retry}</Button>}>
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className="t-meta" role="status" aria-busy="true" data-testid="data-cleanup-loading">
            {copy.loading}
          </p>
        )
      ) : (
        <>
          {result !== null ? <ResultLine testId="data-cleanup-result">{result}</ResultLine> : null}
          {isError ? (
            <span className={styles.stale} role="status">
              <StatusBadge tone="failed">{dataCopy.refreshError}</StatusBadge>
              <Button variant="ghost" onClick={() => void refetch()}>
                {copy.retry}
              </Button>
            </span>
          ) : null}
          <Status view={data} />
          {data.rule !== null && !data.rule.includesCache ? (
            <Notice
              variant="warning"
              role="note"
              flush
              testId="data-cleanup-cache-notice"
              title={copy.cacheNotice.title}
              actions={
                <Button data-testid="data-cleanup-cache-preview" onClick={(e) => open({ kind: "cache", days: data.rule!.afterDays, from: data.rule!.afterDays }, e.currentTarget)}>
                  {copy.cacheNotice.preview}
                </Button>
              }
            >
              <p>{copy.cacheNotice.body(data.rule.afterDays)}</p>
            </Notice>
          ) : null}
          <DaysForm
            view={data}
            value={typed ?? String(data.rule?.afterDays ?? data.days.suggested)}
            error={daysError}
            sending={sending}
            inputRef={input}
            onChange={(value) => {
              setTyped(value);
              setDaysError(null);
            }}
            onSubmit={submit}
            onOff={() => void send("off", 0, null)}
          />
          {failed ? (
            <p className={`${styles.error} t-meta`} role="alert" data-testid="data-cleanup-save-error">
              {copy.saveError}
            </p>
          ) : null}
        </>
      )}
      {dialog !== null ? (
        <CleanupDialog
          kind={dialog.kind}
          days={dialog.days}
          from={dialog.from}
          save={save}
          onClose={() => {
            setDialog(null);
            setFocus("opener");
          }}
          onSaved={() => {
            done(dialog.kind, dialog.days);
            setDialog(null);
            setFocus("heading");
          }}
        />
      ) : null}
    </section>
  );
}

/** Đang tắt hay bật, lượt gần nhất, ai bật, còn bao nhiêu issue chỉ có tiêu đề. */
function Status({ view }: { readonly view: CleanupViewDto }) {
  const now = new Date();
  const state = stateView(view);
  const run = runView(view, now);
  const { rule } = view;
  return (
    <>
      <p className={`${styles.state} t-body`} data-testid="data-cleanup-state" data-state={state.state}>
        <StatusBadge tone={state.state === "off" ? "neutral" : state.state === "running" ? "translating" : "ok"}>{state.badge}</StatusBadge>
        <span>{state.text}</span>
      </p>
      {rule === null ? <p className={`${ops.sub} t-body`}>{copy.off.explain}</p> : null}
      {run !== null ? (
        <p className={`${styles.state} t-body`} data-testid="data-cleanup-last-run" data-result={run.result}>
          {run.result === "partial" ? <StatusBadge tone="warning">{copy.on.partialBadge}</StatusBadge> : null}
          <span>
            {run.text}
            {run.result === "partial" ? (
              <>
                <Link to="/status">{copy.run.statusLink}</Link>.
              </>
            ) : null}
          </span>
        </p>
      ) : null}
      {rule !== null ? (
        <p className={`${ops.muted} t-meta`} data-testid="data-cleanup-by">
          {copy.by(rule.enabledBy, scanTimeOnDay(rule.enabledAt, now))}
        </p>
      ) : null}
      {view.cleanedIssues > 0 ? (
        <p className={`${ops.sub} t-meta`} data-testid="data-cleanup-cleaned">
          {copy.cleanedIssues(countText(view.cleanedIssues))}
        </p>
      ) : null}
    </>
  );
}

interface DaysFormProps {
  readonly view: CleanupViewDto;
  readonly value: string;
  readonly error: string | null;
  readonly sending: "raise" | "off" | null;
  readonly inputRef: React.Ref<HTMLInputElement>;
  readonly onChange: (value: string) => void;
  readonly onSubmit: (view: CleanupViewDto, value: string, e: FormEvent<HTMLFormElement>) => void;
  readonly onOff: () => void;
}

/** Ô số ngày và nút. Đang gửi dùng `aria-disabled` để nút không mất focus. */
function DaysForm({ view, value, error, sending, inputRef, onChange, onSubmit, onOff }: DaysFormProps) {
  const on = view.rule !== null;
  const { min, max } = view.days;
  const disabled = sending !== null ? "true" : undefined;
  return (
    <form className={styles.form} noValidate onSubmit={(e) => onSubmit(view, value, e)}>
      <NumberField
        text={copy.days}
        hint={on ? copy.hintOn(min, max) : copy.hintOff(min, max)}
        error={error}
        inputRef={inputRef}
        value={value}
        onChange={onChange}
        testId="data-cleanup-days"
        errorTestId="data-cleanup-days-error"
      />
      <div className={ops.actions}>
        <Button type="submit" data-testid="data-cleanup-submit" aria-disabled={disabled}>
          {sending === "raise" ? copy.saving : on ? copy.change : copy.preview}
        </Button>
        {on ? (
          <Button variant="ghost" data-testid="data-cleanup-off" aria-disabled={disabled} onClick={onOff}>
            {sending === "off" ? copy.turningOff : copy.turnOff}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
