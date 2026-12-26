import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconX } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { mayTakeFocus } from "../../shared/may-take-focus.ts";
import { CreateError, parseCallNamesInput, rejectedCallNames, type CallNamesError, type CreateFailure, type Draft, type Settled } from "../memo-run/index.ts";
import { copy } from "./channel-selection-copy.ts";
import {
  channelKey,
  channelTitle,
  collapsedRangeLine,
  dayCount,
  failedProblem,
  focusAfterCheck,
  formatDate,
  movesFocusAlways,
  parseProblem,
  problemView,
  selectedViews,
  selectionInputProblems,
  type ChannelList,
  type FocusRequest,
  type ProblemView,
  type Selection,
} from "./channel-selection-logic.ts";
import { DateRange } from "./DateRange.tsx";
import { selectionStore, type SelectionState } from "./selection-store.ts";
import { SourceBlock } from "./SourceBlock.tsx";
import { useBottomInset } from "./use-bottom-inset.ts";
import { useSelectionCheck, type CheckResult } from "./use-selection-check.ts";
import type { SelectionInput } from "./api.ts";
import styles from "./ChannelSelection.module.css";

interface SelectionPanelProps {
  readonly list: ChannelList;
  readonly selection: SelectionState;
  /** Đổi mỗi lần danh sách được tải lại: kết quả kiểm đã có trên danh sách cũ không còn đúng. */
  readonly listStamp: number;
  readonly fullId: string;
  /** Bỏ channel cuối làm khung biến mất (không có danh sách): nơi nhận focus thay. */
  readonly onEmptied: () => void;
  readonly create: PanelCreate;
}

/** Kết quả của lần bấm "Gửi" gần nhất. `dismissed`: người dùng đã làm việc khác nên câu lỗi không còn đúng. */
export interface CreateOutcome {
  readonly seq: number;
  readonly settled: Settled;
  readonly input: SelectionInput;
  /** Bản của lựa chọn và danh sách lúc kết quả về: một trong hai đổi thì câu lỗi không còn hiện. */
  readonly revision: number;
  readonly listStamp: number;
  readonly dismissed: boolean;
}

export interface PanelCreate {
  readonly aiBlocked: boolean;
  readonly runningBlocked: boolean;
  readonly busy: boolean;
  readonly memoShown: boolean;
  readonly outcome: CreateOutcome | null;
  /** Mở hộp xác nhận; khung không tự gửi gì. */
  readonly open: (draft: Draft, opener: HTMLElement | null) => void;
  readonly dismiss: () => void;
}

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

/** Lỗi `selection_invalid` của lần tạo, đọc bằng đúng hàm của bước kiểm. Không hiện được vào đâu thì `null`. */
function rejectedView(outcome: CreateOutcome, list: ChannelList, selection: SelectionState): ProblemView | null {
  if (outcome.settled.kind !== "selection_invalid") return null;
  const problem = parseProblem(outcome.settled.problem);
  if (problem === null) return null;
  const view = viewOf({ input: outcome.input, outcome: { kind: "problem", problem } }, list, selection);
  return view === failedProblem ? null : view;
}

function failureOf(outcome: CreateOutcome, list: ChannelList, selection: SelectionState): CreateFailure | null {
  const { settled } = outcome;
  switch (settled.kind) {
    case "memo_running":
      return { kind: settled.kind, own: "own" in settled };
    case "failed":
      return { kind: settled.kind };
    case "slack_check_failed": {
      const id = settled.workspaceId;
      const workspaceName = list.sources.find((s) => s.workspaceId === id)?.name ?? selection.selected.find((s) => s.workspaceId === id)?.workspaceName ?? "";
      return { kind: "slack_check_failed", workspaceName, check: settled.check };
    }
    case "selection_invalid":
      return rejectedView(outcome, list, selection) === null ? { kind: "failed" } : null;
    default:
      return null;
  }
}

/** Khung "Lựa chọn của bạn": channel đã chọn, khoảng ngày, cách gọi, tạo memo, kiểm tra. Màn hẹp là thanh dính đáy thu gọn được. */
export function SelectionPanel({ list, selection, listStamp, fullId, onEmptied, create }: SelectionPanelProps) {
  const { selected, from } = selection;
  const to = selection.to ?? list.limits.today;
  const max = list.limits.maxChannels;
  const check = useSelectionCheck(selection.revision, listStamp);
  const [open, setOpen] = useState(false);
  /** `always`: focus được chuyển vô điều kiện (người dùng vừa bấm "Tạo memo", hoặc hộp vừa đóng). */
  const [focus, setFocus] = useState<(FocusRequest & { readonly always?: boolean }) | null>(null);
  const [local, setLocal] = useState<{ readonly revision: number; readonly views: readonly ProblemView[] } | null>(null);
  const [callError, setCallError] = useState<{ readonly revision: number; readonly error: CallNamesError; readonly message: string } | null>(null);
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLSpanElement>(null);
  const createRef = useRef<HTMLSpanElement>(null);
  const callRef = useRef<HTMLInputElement>(null);
  useBottomInset(panelRef);

  const views = selectedViews(selected, list);
  const outcome = create.outcome;
  const fresh = outcome !== null && !outcome.dismissed && outcome.revision === selection.revision && outcome.listStamp === listStamp ? outcome : null;
  const single = check.result !== null ? viewOf(check.result, list, selection) : fresh !== null ? rejectedView(fresh, list, selection) : null;
  const problems = local !== null && local.revision === selection.revision ? local.views : single !== null ? [single] : [];
  const rangeProblem = problems.find((p) => p.place === "range") ?? null;
  const panelProblem = problems.find((p) => p.place === "panel") ?? null;
  const channelRejected = problems.find((p) => p.place === "channel") ?? null;
  const workspaceProblem = problems.find((p) => p.place === "workspace") ?? null;
  const failure = fresh !== null ? failureOf(fresh, list, selection) : null;
  const callProblem = callError !== null && callError.revision === selection.revision ? callError : null;
  const blocked = create.aiBlocked ? "ai" : create.runningBlocked ? "running" : null;
  const blockedId = `${titleId}-blocked`;
  const ok: Selection | null = check.result?.outcome.kind === "ok" ? check.result.outcome.selection : null;

  // Sau khi đã vẽ kết quả (và khung đã mở): cuộn tới kết quả rồi đặt focus.
  useEffect(() => {
    if (focus === null) return;
    const removeButtonOf = (key: string | null): HTMLElement | null =>
      Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])
        .find((el) => el.dataset.key === key)
        ?.querySelector("button") ?? null;
    const target = (): HTMLElement | null => {
      switch (focus.kind) {
        case "from":
          return fromRef.current;
        case "to":
          return toRef.current;
        case "check":
          return checkRef.current?.querySelector("button") ?? null;
        case "create":
          return createRef.current?.querySelector("button") ?? null;
        case "call_names":
          return callRef.current;
        case "problem":
          return removeButtonOf(focus.key);
        case "remove":
          return removeButtonOf(focus.key) ?? headingRef.current;
      }
    };
    if (movesFocusAlways(focus)) target()?.focus();
    else {
      if (focus.always === true || mayTakeFocus<Node>(document.activeElement, document.body, checkRef.current)) target()?.focus();
      // Sau focus: ô được focus tự cuộn vào khung, có thể đẩy câu lỗi ngay dưới nó ra khỏi thân khung.
      bodyRef.current?.querySelector("[data-result]")?.scrollIntoView({ block: "nearest" });
    }
    setFocus(null);
  }, [focus]);

  // Kết quả của lần tạo vừa về (hộp đã đóng): bỏ kết quả kiểm cũ, mở hay thu khung, chuyển tới chỗ cần sửa.
  const seen = useRef(outcome?.seq ?? 0);
  useEffect(() => {
    if (outcome === null || outcome.seq === seen.current) return;
    seen.current = outcome.seq;
    check.clear();
    setLocal(null);
    setCallError(null);
    const { kind } = outcome.settled;
    if (kind === "created" || kind === "ai_unavailable") {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (kind === "invalid_call_names") {
      setCallError({ revision: outcome.revision, error: "invalid_call_names", message: rejectedCallNames });
      setFocus({ kind: "call_names", always: true });
      return;
    }
    const request = focusAfterCheck(rejectedView(outcome, list, selection));
    setFocus({ ...(request.kind === "check" ? { kind: "create" as const } : request), always: true });
  }, [outcome]);

  /** Kiểm ở trình duyệt, đạt thì mở hộp xác nhận. Không có đường nào gửi thẳng từ đây. */
  const startCreate = (opener: HTMLElement): void => {
    create.dismiss();
    const names = parseCallNamesInput(selection.callNames);
    const invalid = selectionInputProblems({ count: selected.length, from, to }, list.limits).map((p) =>
      problemView(p, { limits: list.limits, from, to, selected, sources: list.sources }),
    );
    setLocal(invalid.length > 0 ? { revision: selection.revision, views: invalid } : null);
    setCallError(names.ok ? null : { revision: selection.revision, error: names.error, message: names.message });
    if (invalid.length > 0 || !names.ok) {
      check.clear();
      setOpen(true);
      const first = invalid[0] === undefined ? null : focusAfterCheck(invalid[0]);
      setFocus(first === null ? { kind: "call_names", always: true } : { ...(first.kind === "check" ? { kind: "create" as const } : first), always: true });
      return;
    }
    create.open(
      {
        mode: "new",
        channels: views.map(({ entry, name, isPrivate, workspaceName }) => ({ workspaceId: entry.workspaceId, channelId: entry.channelId, name, isPrivate, workspaceName })),
        from,
        to,
        callNames: names.names,
        replaces: false,
        removed: [],
      },
      opener,
    );
  };
  const runCheck = async (): Promise<void> => {
    create.dismiss();
    setLocal(null);
    setCallError(null);
    const result = await check.send({ channels: selected.map(({ workspaceId, channelId }) => ({ workspaceId, channelId })), from, to });
    if (result === null) return;
    setOpen(true);
    setFocus(focusAfterCheck(viewOf(result, list, selection)));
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
        <div className={styles.panelTitleRow}>
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{copy.panelTitle}</h2>
          <span className={styles.toggle}>
            <Button aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} data-testid="catchup-selection-toggle">
              {open ? copy.collapse : copy.expand}
            </Button>
          </span>
        </div>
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
              const fromServer = channelRejected?.key === key ? channelRejected.problem : null;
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
        ) : panelProblem?.code === "no_channel" ? null : (
          <p className={`${styles.muted} t-meta`} data-testid="catchup-selected-empty">{copy.nothing(max)}</p>
        )}
        {panelProblem !== null && (panelProblem.code === "no_channel" || panelProblem.code === "too_many_channels") ? (
          <CheckError problem={panelProblem} />
        ) : null}

        <DateRange from={from} to={to} today={list.limits.today} maxDays={list.limits.maxRangeDays} error={rangeProblem} fromRef={fromRef} toRef={toRef} />

        <CallNames value={selection.callNames} problem={callProblem} inputRef={callRef} onChange={() => setCallError(null)} />

        <div role="status">{ok !== null ? <CheckOk selection={ok} list={list} olderMemo={create.memoShown} /> : null}</div>
        {workspaceProblem !== null ? (
          <div role="alert" data-result="" data-testid="catchup-check-error" data-error={workspaceProblem.code}>
            <SourceBlock workspaceId={workspaceProblem.workspaceId} name={workspaceProblem.name} source={workspaceProblem.source} />
          </div>
        ) : panelProblem !== null && (panelProblem.code === "workspace_not_found" || panelProblem.code === "failed") ? (
          <CheckError problem={panelProblem} />
        ) : null}
        {failure !== null ? <CreateError failure={failure} /> : null}
      </div>

      <div className={styles.panelFoot}>
        {blocked !== null ? (
          <p id={blockedId} className={`${styles.muted} t-meta`} data-testid="catchup-create-blocked" data-reason={blocked}>
            {copy.createBlocked[blocked]}
          </p>
        ) : null}
        {create.busy && failure?.kind !== "memo_running" ? (
          <p className={`${styles.muted} t-meta`} data-testid="catchup-create-busy">{copy.createBusy}</p>
        ) : null}
        <div className={styles.actions}>
          <span ref={createRef}>
            <Button
              variant="primary"
              disabled={blocked !== null}
              aria-describedby={blocked !== null ? blockedId : undefined}
              onClick={(e) => startCreate(e.currentTarget)}
              data-testid="catchup-create"
            >
              {copy.create}
            </Button>
          </span>
          <span ref={checkRef}>
            <Button
              disabled={check.pending}
              aria-busy={check.pending ? "true" : undefined}
              onClick={() => void runCheck()}
              data-testid="catchup-selection-check"
            >
              {check.pending ? copy.checking : copy.check}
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
function CheckOk({ selection, list, olderMemo }: { readonly selection: Selection; readonly list: ChannelList; readonly olderMemo: boolean }) {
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
        {olderMemo ? <p className="t-meta" data-testid="catchup-check-ok-older-memo">{copy.olderMemo}</p> : null}
      </Notice>
    </div>
  );
}

interface CallNamesProps {
  readonly value: string;
  readonly problem: { readonly error: CallNamesError; readonly message: string } | null;
  readonly inputRef: RefObject<HTMLInputElement>;
  readonly onChange: () => void;
}

/** Cách người khác gọi người xem (176f AC-15): một ô, cách nhau bằng dấu phẩy, không bắt buộc. */
function CallNames({ value, problem, inputRef, onChange }: CallNamesProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className={styles.callNames} data-testid="catchup-call-names">
      <label htmlFor={id} className="t-body-strong">{copy.callNamesLabel}</label>
      <input
        id={id}
        ref={inputRef}
        type="text"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onChange();
          selectionStore.setCallNames(e.target.value);
        }}
        className={`${styles.input} ${problem !== null ? styles.inputInvalid : ""} t-ui`}
        aria-invalid={problem !== null ? "true" : undefined}
        aria-describedby={problem !== null ? `${hintId} ${errorId}` : hintId}
        data-testid="catchup-call-names-input"
      />
      <p id={hintId} className={`${styles.muted} t-meta`}>{copy.callNamesHint}</p>
      {problem !== null ? (
        <p id={errorId} role="alert" className={`${styles.errorText} ${styles.wrap} t-meta`} data-result="" data-testid="catchup-call-names-error" data-error={problem.error}>
          {problem.message}
        </p>
      ) : null}
    </div>
  );
}
