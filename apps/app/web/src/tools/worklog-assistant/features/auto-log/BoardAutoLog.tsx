import { Link } from "@tanstack/react-router";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconChevron, IconClock, IconUndo, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { copy } from "./auto-log-copy.ts";
import styles from "./AutoLog.module.css";
import type { BoardAutoView } from "./board-view.ts";
import { focusStaysIn } from "./focus.ts";
import { summaryText } from "./schedule-logic.ts";
import type { BoardAutoLogState } from "./use-board-auto-log.ts";

interface BoardAutoLogProps {
  readonly auto: BoardAutoLogState;
  /** Khung bật tại chỗ đang mở. */
  readonly enableOpen: boolean;
  readonly onEnableOpen: (open: boolean) => void;
  /** Gợi ý một lần đang hiện: dòng "Tự log: tắt" nhường chỗ. */
  readonly hinted: boolean;
  /** Id mọi dòng đã lưu của ngày (giữ, bỏ giữ cả ngày). */
  readonly dayIds: () => readonly number[];
}

/** Dòng tự log ở thanh đáy bảng nháp (205): mỗi trạng thái một dòng, chi tiết bấm mới mở. */
export function BoardAutoLog({ auto, enableOpen, onEnableOpen, hinted, dayIds }: BoardAutoLogProps) {
  const { view, schedule, holdError } = auto;
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const refocus = useKeptFocus(rootRef, auto.enabling || auto.holding || auto.checking);
  // Khung bật mở được hễ lịch đang tắt và có kết nối, không chờ lần nhìn trước.
  const panel = enableOpen && schedule?.enabled === false && schedule.connection === "connected";

  // Mở khung bật (kể cả từ gợi ý): đưa focus tới nút bật.
  const focusOn = () => rootRef.current?.querySelector<HTMLElement>('[data-testid="worklog-auto-log-on"]')?.focus();
  useLayoutEffect(() => {
    if (panel) focusOn();
  }, [panel]);
  // Câu trả lời về muộn: người dùng đã đi chỗ khác thì không kéo focus lại.
  useLayoutEffect(() => {
    if (panel && focusStaysIn(rootRef.current)) focusOn();
  }, [auto.enableFailed]);

  if ((view === null && !panel) || (hinted && view?.action === "enable" && !enableOpen)) return null;
  const detail = view?.detail ?? null;
  const toggles = detail !== null || panel;
  const open = panel || (expanded && detail !== null);
  const Icon = view?.warn === true ? IconWarn : view?.ok === true ? IconCheck : view?.undone === true ? IconUndo : IconClock;
  const text = (
    <span className="t-ui" data-testid="worklog-board-auto-log-text">
      {view?.text ?? copy.board.off}
    </span>
  );
  const holdDay = (held: boolean, label: string, variant: "secondary" | "ghost") => (
    <Button variant={variant} data-testid="worklog-board-hold-day" disabled={auto.holding} onClick={() => void auto.hold(dayIds, held)}>
      {label}
    </Button>
  );

  return (
    <div
      ref={rootRef}
      className={view?.warn === true ? `${styles.al} ${styles.warnLine}` : view?.ok === true ? `${styles.al} ${styles.okLine}` : styles.al}
      data-testid="worklog-board-auto-log"
      data-state={view?.state ?? "off"}
      {...(view?.outcome !== undefined ? { "data-outcome": view.outcome } : {})}
      onClickCapture={refocus.arm}
      onBlur={refocus.blur}
    >
      <div className={styles.row}>
        {toggles ? (
          <button
            type="button"
            className={styles.main}
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            data-testid="worklog-board-auto-log-toggle"
            onClick={() => (panel ? onEnableOpen(false) : setExpanded(!open))}
          >
            <Icon size={16} />
            {text}
            <IconChevron />
          </button>
        ) : (
          <p className={styles.main} role="status">
            <Icon size={16} />
            {text}
          </p>
        )}
        {panel || view === null ? null : view.action === "unhold" ? holdDay(false, copy.board.unhold, "ghost") : <RowAction view={view} auto={auto} onEnableOpen={onEnableOpen} />}
      </div>
      {panel && schedule !== undefined ? (
        <div id={detailId} className={styles.more} data-testid="worklog-auto-log-enable">
          <p className="t-body-strong">{summaryText(schedule, "consent")}</p>
          <p className="t-meta" data-testid="worklog-auto-log-consent">
            {copy.consent}
          </p>
          <div className={styles.acts}>
            <Button variant="secondary" data-testid="worklog-auto-log-on" disabled={auto.enabling} aria-busy={auto.enabling} onClick={() => auto.turnOn(() => onEnableOpen(false))}>
              {auto.enableFailed ? copy.retry : copy.on}
            </Button>
            <SettingsLink label={copy.board.changeTime} />
          </div>
        </div>
      ) : open && detail !== null ? (
        <div id={detailId} className={styles.more} data-testid="worklog-board-auto-log-detail">
          <dl className={`${styles.facts} t-ui`}>
            {detail.facts.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className={styles.acts}>
            {detail.holdDay ? holdDay(true, copy.board.holdDay, "secondary") : null}
            {detail.settings ? <SettingsLink label={copy.board.changeTime} /> : null}
          </div>
        </div>
      ) : null}
      {holdError !== null ? (
        <p className={`${styles.bad} t-meta`} role="alert">
          {holdError.held ? copy.board.holdFailed : copy.board.unholdFailed}
        </p>
      ) : null}
    </div>
  );
}

function SettingsLink({ label, testId = "worklog-board-auto-log-settings" }: { readonly label: string; readonly testId?: string }) {
  return (
    <Link to="/worklog-assistant" hash="tu-log" className={`${styles.link} t-ui`} data-testid={testId}>
      {label}
    </Link>
  );
}

function RowAction({ view, auto, onEnableOpen }: { readonly view: BoardAutoView; readonly auto: BoardAutoLogState; readonly onEnableOpen: (open: boolean) => void }) {
  const b = copy.board;
  const button = (testId: string, label: string, onClick: () => void) => (
    <Button variant="ghost" data-testid={testId} disabled={auto.enabling} onClick={onClick}>
      {label}
    </Button>
  );
  switch (view.action) {
    case "enable":
      return button("worklog-board-auto-log-enable", b.enable, () => onEnableOpen(true));
    case "recheck":
      return button("worklog-board-auto-log-recheck", b.recheck, auto.recheck);
    case "reload":
      return button("worklog-board-auto-log-reload", copy.reload, auto.reload);
    case "connect":
    case "reconnect":
      return (
        <Link to="/worklog-assistant" className={`${styles.link} t-ui`} data-testid="worklog-board-auto-log-connect">
          {view.action === "connect" ? b.connect : copy.settings.reconnect}
        </Link>
      );
    case "rules":
      return (
        <Link to="/worklog-assistant/rules" className={`${styles.link} t-ui`} data-testid="worklog-board-auto-log-rules">
          {b.openRules}
        </Link>
      );
    case "change":
      return <SettingsLink label={b.change} />;
    default:
      return null;
  }
}

/**
 * Bấm một nút mà nút đó biến mất (bật xong, giữ cả ngày): focus ở lại trong dòng tự log, không rơi về body. Trả đúng một lần, sau khi
 * việc xong; bấm ra ngoài dòng thì thôi.
 */
function useKeptFocus(rootRef: React.RefObject<HTMLDivElement>, busy: boolean) {
  const armed = useRef(false);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || rootRef.current?.contains(e.target) !== true) armed.current = false;
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [rootRef]);
  useLayoutEffect(() => {
    if (!armed.current || busy || document.activeElement !== document.body) return;
    const next = rootRef.current?.querySelector<HTMLElement>("button:not(:disabled), a");
    if (next === null || next === undefined) return;
    armed.current = false;
    next.focus({ preventScroll: true });
  });
  return {
    arm: () => void (armed.current = true),
    blur: (e: React.FocusEvent) => {
      if (e.relatedTarget !== null && !e.currentTarget.contains(e.relatedTarget)) armed.current = false;
    },
  };
}
