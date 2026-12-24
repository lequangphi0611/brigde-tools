import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconX } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { mayTakeFocus } from "../../shared/may-take-focus.ts";
import { copy } from "./channel-selection-copy.ts";
import {
  channelKey,
  channelTitle,
  collapsedRangeLine,
  dayCount,
  failedProblem,
  formatDate,
  problemView,
  selectedViews,
  type ChannelList,
  type ProblemView,
  type Selection,
} from "./channel-selection-logic.ts";
import { DateRange } from "./DateRange.tsx";
import { selectionStore, type SelectionState } from "./selection-store.ts";
import { SourceBlock } from "./SourceBlock.tsx";
import { useBottomInset } from "./use-bottom-inset.ts";
import { useSelectionCheck, type CheckResult } from "./use-selection-check.ts";
import styles from "./ChannelSelection.module.css";

interface SelectionPanelProps {
  readonly list: ChannelList;
  readonly selection: SelectionState;
  /** Đổi mỗi lần danh sách được tải lại: kết quả kiểm trên danh sách cũ không còn đúng. */
  readonly listStamp: number;
  readonly fullId: string;
  /** Bỏ channel cuối làm khung biến mất (không có danh sách): nơi nhận focus thay. */
  readonly onEmptied: () => void;
}

type FocusRequest = { readonly kind: "from" | "to" | "check" | "result" } | { readonly kind: "remove"; readonly key: string | null };

/** Lỗi của lần kiểm → câu và chỗ hiện. Lỗi channel không khớp mục nào đã gửi thì là câu lỗi chung. */
function viewOf(result: CheckResult | null, list: ChannelList, selection: SelectionState): ProblemView | null {
  if (result === null || result.outcome.kind === "ok") return null;
  if (result.outcome.kind === "failed") return failedProblem;
  const view = problemView(result.outcome.problem, {
    limits: list.limits,
    from: result.input.from,
    to: result.input.to,
    selected: selection.selected,
    sources: list.sources,
  });
  return view.place === "channel" && !selection.selected.some((s) => channelKey(s) === view.key) ? failedProblem : view;
}

/** Khung "Lựa chọn của bạn": channel đã chọn, khoảng ngày, kiểm tra. Màn hẹp là thanh dính đáy thu gọn được. */
export function SelectionPanel({ list, selection, listStamp, fullId, onEmptied }: SelectionPanelProps) {
  const { selected, from } = selection;
  const to = selection.to ?? list.limits.today;
  const max = list.limits.maxChannels;
  const check = useSelectionCheck(`${selection.revision}:${listStamp}`);
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLSpanElement>(null);
  useBottomInset(panelRef);

  const views = selectedViews(selected, list);
  const problem = viewOf(check.result, list, selection);
  const ok: Selection | null = check.result?.outcome.kind === "ok" ? check.result.outcome.selection : null;

  // Sau khi đã vẽ kết quả (và khung đã mở): cuộn tới kết quả rồi đặt focus.
  useEffect(() => {
    if (focus === null) return;
    const button = checkRef.current?.querySelector("button") ?? null;
    if (focus.kind === "remove") {
      const row = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[data-key]") ?? []).find((el) => el.dataset.key === focus.key);
      (row?.querySelector("button") ?? headingRef.current)?.focus();
    } else {
      bodyRef.current?.querySelector("[data-result]")?.scrollIntoView({ block: "nearest" });
      if (mayTakeFocus<Node>(document.activeElement, document.body, checkRef.current)) {
        const target =
          focus.kind === "from" ? fromRef.current : focus.kind === "to" ? toRef.current : focus.kind === "check" ? button : null;
        target?.focus();
      }
    }
    setFocus(null);
  }, [focus]);

  const runCheck = async (): Promise<void> => {
    const result = await check.send({ channels: selected.map(({ workspaceId, channelId }) => ({ workspaceId, channelId })), from, to });
    if (result === null) return;
    setOpen(true);
    const view = viewOf(result, list, selection);
    if (view?.place === "range") setFocus({ kind: view.invalid.from ? "from" : "to" });
    else if (view?.place === "channel") setFocus({ kind: "remove", key: view.key });
    else setFocus({ kind: "check" });
  };

  const remove = (index: number): void => {
    const entry = selected[index];
    if (entry === undefined) return;
    const next = selected[index + 1] ?? selected[index - 1];
    if (next === undefined) onEmptied();
    selectionStore.remove([entry]);
    setFocus({ kind: "remove", key: next === undefined ? null : channelKey(next) });
  };

  return (
    <section ref={panelRef} className={styles.panel} aria-labelledby={titleId} data-testid="catchup-selection" data-open={open}>
      <div className={styles.panelHead}>
        <h2 id={titleId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{copy.panelTitle}</h2>
        <div role="status">
          <p className="t-meta" data-testid="catchup-selection-count">{copy.selected(selected.length, max)}</p>
        </div>
        {selected.length >= max ? (
          <p id={fullId} className={`${styles.warnText} t-meta`} data-testid="catchup-selection-full">{copy.full}</p>
        ) : null}
        <p className={`${styles.summary} t-meta`} data-testid="catchup-selection-summary">{collapsedRangeLine(from, to)}</p>
      </div>

      <div id={bodyId} ref={bodyRef} className={styles.panelBody}>
        {views.length > 0 ? (
          <ul className={styles.selectedList} data-testid="catchup-selected-list">
            {views.map((view, index) => {
              const key = channelKey(view.entry);
              const fromServer = problem?.place === "channel" && problem.key === key ? problem.problem : null;
              const shown = fromServer ?? view.problem;
              return (
                <li
                  key={key}
                  className={styles.selected}
                  data-testid="catchup-selected"
                  data-key={key}
                  data-workspace-id={view.entry.workspaceId}
                  data-channel-id={view.entry.channelId}
                  {...(shown !== null ? { "data-problem": shown.code } : {})}
                  {...(fromServer !== null ? { "data-result": "" } : {})}
                >
                  <div className={styles.selectedText}>
                    <span className={`${styles.wrap} t-ui`}>{view.title}</span>
                    <span className={`${styles.muted} ${styles.wrap} t-meta`}>{view.workspaceName}</span>
                    {shown !== null ? (
                      <span className={`${shown.tone === "warning" ? styles.warnText : styles.errorText} t-meta`} data-testid="catchup-selected-problem">
                        {shown.message}
                      </span>
                    ) : null}
                  </div>
                  <IconButton label={copy.remove(view.title, view.workspaceName)} onClick={() => remove(index)} data-testid="catchup-selected-remove">
                    <IconX />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        ) : problem?.place === "panel" && problem.code === "no_channel" ? null : (
          <p className={`${styles.muted} t-meta`} data-testid="catchup-selected-empty">{copy.nothing(max)}</p>
        )}
        {problem?.place === "panel" && (problem.code === "no_channel" || problem.code === "too_many_channels") ? (
          <CheckError problem={problem} />
        ) : null}

        <DateRange from={from} to={to} today={list.limits.today} error={problem?.place === "range" ? problem : null} fromRef={fromRef} toRef={toRef} />

        <div role="status">{ok !== null ? <CheckOk selection={ok} list={list} /> : null}</div>
        {problem?.place === "workspace" ? (
          <div role="alert" data-result="" data-testid="catchup-check-error" data-error={problem.code}>
            <SourceBlock workspaceId={problem.workspaceId} name={problem.name} source={problem.source} />
          </div>
        ) : problem?.place === "panel" && (problem.code === "workspace_not_found" || problem.code === "failed") ? (
          <CheckError problem={problem} />
        ) : null}
      </div>

      <div className={styles.panelFoot}>
        {/* 176f: nút "Tạo memo" đứng trước nút kiểm trong hàng này. */}
        <div className={styles.actions}>
          <span ref={checkRef}>
            <Button
              variant="primary"
              disabled={check.pending}
              aria-busy={check.pending ? "true" : undefined}
              onClick={() => void runCheck()}
              data-testid="catchup-selection-check"
            >
              {check.pending ? copy.checking : copy.check}
            </Button>
          </span>
          <span className={styles.toggle}>
            <Button aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} data-testid="catchup-selection-toggle">
              {open ? copy.collapse : copy.expand}
            </Button>
          </span>
        </div>
        <div role="status">
          {check.pending ? <p className={`${styles.muted} t-meta`} data-testid="catchup-check-pending">{copy.checkPending}</p> : null}
        </div>
      </div>
    </section>
  );
}

function CheckError({ problem }: { readonly problem: Extract<ProblemView, { place: "panel" }> }) {
  return (
    <p role="alert" className={`${styles.errorText} t-meta`} data-result="" data-testid="catchup-check-error" data-error={problem.code}>
      {problem.message}
    </p>
  );
}

/** Channel và ngày lấy từ `selection` server trả, không lấy từ store. */
function CheckOk({ selection, list }: { readonly selection: Selection; readonly list: ChannelList }) {
  const nameOf = (id: number): string => list.sources.find((s) => s.workspaceId === id)?.name ?? "";
  return (
    <div data-result="">
      <Notice variant="success" flush testId="catchup-check-ok" title={copy.okTitle}>
        {selection.channels.map((c) => (
          <p key={channelKey(c)} className={`${styles.wrap} t-meta`} data-testid="catchup-check-ok-channel">
            {copy.okChannel(channelTitle(c), nameOf(c.workspaceId))}
          </p>
        ))}
        <p className="t-meta" data-testid="catchup-check-ok-range">
          {copy.okRange(formatDate(selection.from), formatDate(selection.to), dayCount(selection.from, selection.to) ?? 0)}
        </p>
        <p className="t-meta">{copy.okNotRead}</p>
      </Notice>
    </div>
  );
}
