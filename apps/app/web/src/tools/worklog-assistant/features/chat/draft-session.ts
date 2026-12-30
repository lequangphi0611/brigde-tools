import type { AppRun } from "../auto-log/index.ts";
import type { DraftDayDto, DraftDayPayload, SaveDraftOutcome } from "./api.ts";
import {
  boardProblem,
  boardReducer,
  initialBoard,
  isBlankNew,
  isBlankText,
  isDirty,
  onlyReturned,
  MAX_ENTRIES_PER_DAY,
  payloadOf,
  removedOnly,
  rowDirty,
  sameContent,
  sameDay,
  sameText,
  textOf,
  withMarks,
  withoutUncertain,
  type BoardAction,
  type BoardProblem,
  type BoardRow,
  type BoardState,
  type RowField,
  type RowText,
  type SentRow,
} from "./board-logic.ts";

/**
 * Bộ điều phối của bảng nháp (201 D-8): giữ form, dòng đang mở, Hoàn tác và việc tự lưu. Thuần (nhận hàm `put`, dùng `setTimeout`), đọc
 * được đồng bộ để quyết lúc nào gửi: `PUT` ghi cả ngày nên mỗi lúc một request, request sau dùng phiên bản mới nhất.
 */

export const IDLE_SAVE_MS = 1500;
export const SAVING_SHOWN_AFTER_MS = 400;
/** `PUT` (và lần đọc lại sau `409`) không trả lời quá hạn này thì huỷ và coi là app không phản hồi. */
export const SAVE_TIMEOUT_MS = 15_000;
/** 206: app đang log (`batch_in_progress`) thì lần tự lưu thử lại sau chừng này, không báo lỗi. */
export const BATCH_RETRY_MS = 3000;

/** Nút đang đợi lưu xong: quyết chữ "Chưa log" / "Chưa chuyển". */
export type SaveWant = "log" | "move";

export type SaveFailure =
  | { readonly kind: "problem"; readonly problem: BoardProblem; readonly want: SaveWant | null }
  | { readonly kind: "app" | "batch"; readonly want: SaveWant | null };

export type UndoStep =
  | { readonly kind: "edit"; readonly key: string; readonly no: number; readonly before: RowText }
  | { readonly kind: "delete"; readonly id?: number | null; readonly index: number; readonly no: number; readonly text: RowText; readonly marks?: Pick<BoardRow, "held" | "uncertain" | "uncertainTicket">; readonly was?: number | null };

export type FocusTarget = { readonly key: string; readonly field: RowField | "pen" } | { readonly field: "add" };

/** Câu cho trình đọc màn hình; `seq` đổi thì đọc lại kể cả khi câu như cũ. */
export type Announcement =
  | { readonly kind: "deleted"; readonly no: number }
  | { readonly kind: "undone"; readonly step: UndoStep }
  | { readonly kind: "recovered" }
  | { readonly kind: "logged_old"; readonly no: number };

export interface SessionState {
  readonly board: BoardState;
  readonly openKey: string | null;
  readonly saving: boolean;
  /** Lưu lâu (hoặc có nút đang đợi): hiện "Đang lưu…". */
  readonly slow: boolean;
  /** Lần gửi không có câu trả lời: không biết app đã ghi chưa, nên chưa coi là đã lưu kể cả khi form về bản gốc. */
  readonly unsure: boolean;
  /** 206: lần lưu vừa rồi gặp app đang log, đang đợi thử lại. */
  readonly waitingBatch: boolean;
  /** 206: số của dòng đang sửa dở vừa bị bỏ vì app đã log bản đã lưu; `null` = không có. */
  readonly dropped: number | null;
  readonly failure: SaveFailure | null;
  /** Lỗi cho trình đọc màn hình: còn tới khi lưu được, để gõ tiếp không làm đọc lại cùng một câu. */
  readonly alert: SaveFailure | null;
  readonly savedAt: number | null;
  readonly want: SaveWant | null;
  readonly chatPending: boolean;
  readonly undo: UndoStep | null;
  readonly focus: { readonly target: FocusTarget; readonly seq: number; readonly reveal: boolean } | null;
  readonly announce: (Announcement & { readonly seq: number }) | null;
}

export const initialSession: SessionState = {
  board: initialBoard,
  openKey: null,
  saving: false,
  slow: false,
  unsure: false,
  waitingBatch: false,
  dropped: null,
  failure: null,
  alert: null,
  savedAt: null,
  want: null,
  chatPending: false,
  undo: null,
  focus: null,
  announce: null,
};

export interface SessionDeps {
  readonly put: (date: string, payload: DraftDayPayload, signal: AbortSignal) => Promise<SaveDraftOutcome>;
  /** `GET /drafts`, chỉ khi `409` tới sau một lần mất phản hồi; `null` = đọc hỏng. */
  readonly read: (date: string, signal: AbortSignal) => Promise<DraftDayDto | null>;
  /** `PUT` 200: cập nhật cache nháp và nhắc còn nháp. */
  readonly onSaved: (date: string, day: DraftDayDto) => void;
  /** 206: lần tự log của ngày. Hỏi khi gặp `409` để biết có phải app vừa log. */
  readonly appRun?: (date: string, signal: AbortSignal) => Promise<AppRun>;
}

/** `idle` = ngừng gõ; `commit` = đóng, thêm, xoá, hoàn tác, thử lại; `blur` = vừa rời ô mã ticket. */
type Trigger = "idle" | "commit" | "blur";

/** Còn thứ chưa chắc đã ở trên app: đang gửi, lần gửi trước mất phản hồi, hay form khác bản đã lưu. */
export const hasUnsaved = (state: SessionState): boolean => state.saving || state.unsure || isDirty(state.board);

/** Bản đã gửi mà không có câu trả lời: app có thể đã ghi. */
interface LostSave {
  readonly date: string;
  readonly payload: DraftDayPayload;
  readonly sent: readonly SentRow[];
  readonly baseIds: readonly number[];
}

/** Gọi với hạn chờ; lỗi hay quá hạn thì trả `fallback`. */
async function timed<T>(run: (signal: AbortSignal) => Promise<T>, fallback: T): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), SAVE_TIMEOUT_MS);
  try {
    return await run(abort.signal);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export function createDraftSession(deps: SessionDeps) {
  let state = initialSession;
  const listeners = new Set<() => void>();
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let blurTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<boolean> | null = null;
  /** Có thay đổi tới trong lúc đang gửi và đã tới lúc lưu. */
  let again = false;
  /** Vừa có lần không lưu được: lần được sau đó báo cho trình đọc màn hình. */
  let broken = false;
  let stopped = false;
  let ticketFocus: string | null = null;
  /** Lần tự lưu lúc ngừng gõ bị hoãn vì đang đứng trong ô mã: rời ô thì lưu. */
  let held = false;
  /** Mọi bản mất phản hồi từ cùng một phiên bản gốc (mỗi lần thử lại có thể kèm chữ gõ thêm). */
  let lost: LostSave[] = [];
  /** Những nơi đang đợi người dùng rời ô mã (lượt chat bảo log khi còn gõ dở). */
  let ticketWaiters: Array<() => void> = [];
  /** Chữ của dòng lúc mở (hay lúc người dùng làm việc khác gần nhất), để biết đóng dòng có gì để hoàn tác. */
  let opened: { readonly key: string; readonly text: RowText } | null = null;
  let flushing: Promise<boolean> | null = null;
  /** 205: lần giữ, bỏ giữ gần nhất của từng dòng; `at` để biết câu trả lời của `PUT` nào gửi trước lúc đó. */
  const marks = new Map<number, { readonly held: boolean; readonly at: number }>();
  /** 206: dòng đã xác nhận chưa có trên Jira, như `marks`. */
  const confirmations = new Map<number, number>();
  let markSeq = 0;
  let batchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 206: phiên bản nháp lần đầu thấy mỗi lần tự log: form ở phiên bản đó trở đi là đã nhận bản sau lần log. */
  const runVersions = new Map<string, number>();
  /** Ngày từng thấy app đang log: form có thể đã đọc giữa chừng, khi một phần dòng đã bị bỏ. */
  const seenRunning = new Set<string>();
  let seq = 0;

  const set = (patch: Partial<SessionState>) => {
    state = { ...state, ...patch };
    for (const l of listeners) l();
  };
  const apply = (action: BoardAction, patch: Partial<SessionState> = {}) => set({ ...patch, board: boardReducer(state.board, action) });
  const rowOf = (key: string) => state.board.rows.find((r) => r.key === key);
  const indexOf = (key: string) => state.board.rows.findIndex((r) => r.key === key);
  const focusOn = (target: FocusTarget, reveal = false) => set({ focus: { target, reveal, seq: ++seq } });
  const say = (a: Announcement) => set({ announce: { ...a, seq: ++seq } });
  const clearIdle = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = null;
  };
  const clearBatch = () => {
    if (batchTimer !== null) clearTimeout(batchTimer);
    batchTimer = null;
  };
  const clearBlur = () => {
    if (blurTimer !== null) clearTimeout(blurTimer);
    blurTimer = null;
  };
  const fail = (failure: SaveFailure, patch: Partial<SessionState> = {}) => {
    broken = true;
    set({ ...patch, failure, alert: failure });
  };
  const leaveTicket = () => {
    ticketFocus = null;
    const waiting = ticketWaiters;
    ticketWaiters = [];
    for (const resume of waiting) resume();
  };
  /** Đang gõ dở trong ô mã (khác mã đã lưu). */
  const typingTicket = (): boolean => {
    const row = ticketFocus === null ? undefined : rowOf(ticketFocus);
    return row !== undefined && row.ticket !== (row.saved?.ticket ?? "");
  };
  /** Người dùng làm việc khác: Hoàn tác sửa dòng đang mở chỉ tính từ lúc này. */
  const rebase = () => {
    const row = state.openKey === null ? undefined : rowOf(state.openKey);
    opened = row === undefined ? null : { key: row.key, text: textOf(row) };
  };
  const forgetLost = () => {
    lost = [];
    if (state.unsure) set({ unsure: false });
  };

  /** Gửi ngay (một request). `true` = lần này lưu được. */
  const send = (want: SaveWant | null, quiet = false): Promise<boolean> => {
    clearIdle();
    clearBatch();
    if (state.waitingBatch) set({ waitingBatch: false });
    again = false;
    held = false;
    const problemNow = boardProblem(state.board);
    if (problemNow !== null) {
      apply({ type: "attempt" });
      fail({ kind: "problem", problem: boardProblem(state.board)!, want });
      return Promise.resolve(false);
    }
    const body = payloadOf(state.board);
    const date = state.board.date;
    if (body === null || date === null) return Promise.resolve(false);
    const slowTimer = setTimeout(() => set({ slow: true }), SAVING_SHOWN_AFTER_MS);
    set({ saving: true, slow: want !== null });
    const base = state.board.base!;
    const attempt: LostSave = { date, payload: body.payload, sent: body.sent, baseIds: base.entries.map((e) => e.id) };
    const since = markSeq;
    const run = (async (): Promise<boolean> => {
      let outcome = await timed<SaveDraftOutcome>((signal) => deps.put(date, attempt.payload, signal), { kind: "app_error" });
      let sent = attempt.sent;
      // `409` ngay sau một lần mất phản hồi: có thể chính lần đó đã ghi. Đúng nội dung đã gửi thì nhận bản trên app, khác thì là xung đột.
      const mine = lost.filter((l) => l.date === date && l.payload.baseVersion === attempt.payload.baseVersion);
      if (outcome.kind === "version_conflict" && mine.length > 0) {
        const day = await timed((signal) => deps.read(date, signal), null);
        const written = day === null ? undefined : mine.find((l) => sameContent(l.payload, day, l.baseIds));
        if (day !== null && written !== undefined) {
          outcome = { kind: "ok", changed: true, day };
          sent = written.sent;
          again = true;
        }
      }
      // 206: `409` vì app vừa tự log thì không phải xung đột: bỏ dòng đã log, giữ phần người dùng đang sửa. Chỉ khi chắc: có dòng đã log, form
      // chưa nhận bản sau lần log, số dòng bị bớt khớp, và không có lần lưu mất phản hồi (dòng mới của nó có thể đã ghi rồi đã log).
      // 207: ngày đã tự log mà app chỉ thêm dòng đang giữ (hoàn tác trả về) thì thêm vào form, cũng giữ chữ đang gõ.
      let logged: { readonly day: DraftDayDto; readonly removed: readonly number[] } | null = null;
      if (outcome.kind === "version_conflict" && deps.appRun !== undefined && !lost.some((l) => l.date === date)) {
        const run = await timed((signal) => deps.appRun!(date, signal), null);
        if (run === "running") outcome = { kind: "batch_in_progress" };
        else if (run !== null && run.loggedLines > 0) {
          const day = await timed((signal) => deps.read(date, signal), null);
          const unseen = base.version < (runVersions.get(`${date} ${run.run}`) ?? run.version);
          const removed = day === null || !unseen ? null : removedOnly(base, day);
          if (day !== null && removed !== null && (removed.length === run.loggedLines || (seenRunning.has(date) && removed.length < run.loggedLines))) {
            logged = { day, removed };
            runVersions.set(`${date} ${run.run}`, day.version);
          } else if (day !== null && onlyReturned(base, day)) logged = { day, removed: [] }; // 207: hoàn tác trả dòng về
        }
      }
      clearTimeout(slowTimer);
      inFlight = null;
      if (outcome.kind === "ok") {
        const later = new Map([...marks].flatMap(([id, m]) => (m.at > since ? [[id, m.held] as const] : [])));
        const confirmed = new Set([...confirmations].flatMap(([id, at]) => (at > since ? [id] : [])));
        outcome = { ...outcome, day: withoutUncertain(withMarks(outcome.day, later), confirmed) };
        deps.onSaved(date, outcome.day);
      }
      // Đã sang ngày khác hay rời trang: câu trả lời chỉ còn giá trị cho cache.
      if (state.board.date !== date) {
        set({ saving: false, slow: false });
        if (again) trigger("idle");
        return outcome.kind === "ok";
      }
      const idle = { saving: false, slow: false, waitingBatch: false } as const;
      let saved = false;
      switch (outcome.kind) {
        case "ok":
          lost = [];
          apply({ type: "merge", day: outcome.day, sent, openKey: state.openKey }, { ...idle, unsure: false, failure: null, alert: null, savedAt: Date.now() });
          if (broken) {
            broken = false;
            say({ kind: "recovered" });
          }
          saved = true;
          break;
        case "invalid_draft": {
          forgetLost();
          apply({ type: "invalid", sent, issues: outcome.issues }, idle);
          const problem = boardProblem(state.board);
          if (problem !== null) fail({ kind: "problem", problem, want: state.want ?? want });
          else if (state.board.issues.length < outcome.issues.length) {
            // Lỗi của chữ người dùng đã sửa: gửi lại bản mới (còn đang gõ thì để lần "ngừng gõ" lo).
            again = again || idleTimer === null;
            saved = true;
          } else fail({ kind: "app", want: state.want ?? want });
          break;
        }
        case "version_conflict": {
          forgetLost();
          if (logged !== null) {
            deps.onSaved(date, logged.day);
            const before = state.board.rows;
            apply({ type: "logged", ...logged }, { ...idle, failure: null, alert: null, undo: null });
            const left = new Set(state.board.rows.map((r) => r.key));
            if (state.openKey !== null && !left.has(state.openKey)) {
              opened = null;
              leaveTicket();
              set({ openKey: null });
            }
            const lostEdit = before.findIndex((r) => !left.has(r.key) && rowDirty(r));
            if (lostEdit >= 0) {
              set({ dropped: lostEdit + 1 });
              say({ kind: "logged_old", no: lostEdit + 1 });
            }
            again = true;
            saved = true;
            break;
          }
          again = false;
          apply({ type: "conflict", version: outcome.version }, { ...idle, failure: null, alert: null, undo: null });
          break;
        }
        case "batch_in_progress":
          if (!quiet) {
            fail({ kind: "batch", want: state.want ?? want }, idle);
            break;
          }
          set({ ...idle, waitingBatch: true, failure: null, alert: null });
          again = false;
          if (!stopped)
            batchTimer = setTimeout(() => {
              batchTimer = null;
              trigger("idle");
            }, BATCH_RETRY_MS);
          break;
        default:
          lost = [...mine, attempt];
          fail({ kind: "app", want: state.want ?? want }, { ...idle, unsure: true });
          break;
      }
      if (again) trigger("idle");
      return saved;
    })();
    inFlight = run;
    return run;
  };

  const trigger = (mode: Trigger): void => {
    if (stopped || state.board.conflict !== null || state.chatPending) return;
    // Trước khi xét còn thay đổi không: form có thể đã về bản gốc trong khi bản khác đang bay. `PUT` xong sẽ xét lại.
    if (inFlight !== null) {
      again = true;
      return;
    }
    if (!state.unsure && !isDirty(state.board)) {
      // Sửa rồi về đúng bản đã lưu: không còn gì để báo lỗi.
      if (state.failure !== null && boardProblem(state.board) === null) set({ failure: null, alert: null });
      return;
    }
    // Đang đứng trong ô mã thì chưa lưu gì ("SM-1" gõ dở của "SM-12" vẫn đúng dạng).
    if (mode === "idle" && ticketFocus !== null) {
      held = true;
      return;
    }
    if (typingTicket()) return;
    // Rời ô không đổi câu "Chưa log" của lần bấm trước đó.
    const want = mode === "blur" && state.failure !== null ? state.failure.want : null;
    void send(want, want === null);
  };

  /** Đóng dòng đang mở (không lưu, không đặt focus). Trả `true` khi dòng bị bỏ vì còn trống. */
  const closeOpen = (): boolean => {
    const key = state.openKey;
    if (key === null) return false;
    const row = rowOf(key);
    const before = opened?.key === key ? opened.text : null;
    opened = null;
    leaveTicket();
    if (row === undefined) {
      set({ openKey: null });
      return false;
    }
    if (isBlankNew(row)) {
      apply({ type: "remove", key }, { openKey: null });
      return true;
    }
    let undo = state.undo;
    if (before !== null && !isBlankText(before) && !sameText(before, textOf(row))) undo = { kind: "edit", key, no: indexOf(key) + 1, before };
    apply({ type: "close", key }, { openKey: null, undo: state.board.conflict === null ? undo : null });
    return false;
  };

  const openRow = (key: string, field: RowField, reveal: boolean): void => {
    closeOpen();
    const row = rowOf(key);
    if (row === undefined) return;
    opened = { key, text: textOf(row) };
    set({ openKey: key });
    focusOn({ key, field }, reveal);
  };

  const close = (): void => {
    const key = state.openKey;
    if (key === null) return;
    const gone = closeOpen();
    focusOn(gone ? { field: "add" } : { key, field: "pen" });
    trigger("commit");
  };

  /** Mở dòng (nếu chưa mở) và focus đúng ô. */
  const reveal = (key: string, field: RowField): void => {
    if (state.openKey === key) return focusOn({ key, field }, true);
    openRow(key, field, true);
    trigger("commit");
  };
  const goToProblem = (): void => {
    const problem = state.failure?.kind === "problem" ? state.failure.problem : null;
    if (problem?.kind === "rows") reveal(problem.key, problem.field);
  };

  const flushAll = async (want: SaveWant | null, show: boolean, quiet: boolean): Promise<boolean> => {
    clearIdle();
    clearBlur();
    const date = state.board.date;
    if (want !== null) set({ want, ...(state.saving ? { slow: true } : {}) });
    try {
      for (;;) {
        if (inFlight !== null) {
          // Lần đang bay vừa không có câu trả lời: dừng luôn, không bắt người dùng đợi thêm một hạn chờ.
          if (!(await inFlight) && (state.failure?.kind === "app" || state.failure?.kind === "batch")) break;
          continue;
        }
        if (state.board.conflict !== null || state.board.date !== date) return false;
        if (!state.unsure && !isDirty(state.board)) {
          if (want !== null) {
            set({ undo: null });
            rebase();
          }
          return true;
        }
        if (stopped || !(await send(want, quiet))) break;
      }
      const problem = state.failure?.kind === "problem" ? state.failure.problem : null;
      if (show && problem?.kind === "rows") {
        // Không lưu thêm: lần này vừa không lưu được.
        if (state.openKey === problem.key) focusOn({ key: problem.key, field: problem.field }, true);
        else openRow(problem.key, problem.field, true);
      }
      return false;
    } finally {
      if (want !== null) set({ want: null });
    }
  };

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start() {
      stopped = false;
    },
    /** Trang gỡ: không còn lần lưu nào được đặt lịch. */
    stop() {
      stopped = true;
      clearBatch();
      clearIdle();
      clearBlur();
      leaveTicket();
    },

    /** Bản đọc từ app (mở ngày, focus, sau lượt chat). Form còn thay đổi thì giữ nguyên: lần lưu sau sẽ gặp `409`. */
    adopt(day: DraftDayDto) {
      const { board } = state;
      if (board.date !== day.date) {
        clearBatch();
        clearIdle();
        clearBlur();
        opened = null;
        leaveTicket();
        broken = false;
        lost = [];
        apply({ type: "reset", day }, { openKey: null, unsure: false, failure: null, alert: null, savedAt: null, undo: null, saving: false, slow: false, waitingBatch: false, focus: null, announce: null, dropped: null });
        return;
      }
      if (hasUnsaved(state) || board.conflict !== null || sameDay(board.base, day)) return;
      lost = [];
      apply({ type: "reset", day }, { unsure: false, failure: null, alert: null, undo: null });
      // Form vừa dựng lại từ bản khác (AI, nơi khác): mốc Hoàn tác phải theo chữ mới, không đưa về chữ trước đó.
      if (state.openKey !== null && rowOf(state.openKey) === undefined) {
        set({ openKey: null });
        leaveTicket();
      }
      rebase();
    },
    /** "Tải bản mới nhất" sau `409`: bỏ thay đổi chưa lưu. */
    reload(day: DraftDayDto) {
      clearBatch();
      clearIdle();
      opened = null;
      leaveTicket();
      broken = false;
      lost = [];
      set({ board: boardReducer(initialBoard, { type: "reset", day }), openKey: null, unsure: false, waitingBatch: false, failure: null, alert: null, undo: null, savedAt: null, dropped: null });
    },

    /** 205: app đã ghi dấu giữ; form nhận ngay, kể cả khi còn chữ chưa lưu (bản đọc lại lúc đó không dựng lại form). */
    mark(ids: readonly number[], held: boolean) {
      markSeq += 1;
      for (const id of ids) marks.set(id, { held, at: markSeq });
      const undo = state.undo;
      // Dòng vừa xoá còn chờ Hoàn tác cũng nhận dấu.
      const patched = undo?.kind === "delete" && typeof undo.id === "number" && ids.includes(undo.id) ? { ...undo, marks: { ...undo.marks, held } } : undo;
      apply({ type: "mark", ids, held }, { undo: patched });
    },

    /** 206: lần tự log của ngày mà màn đang thấy. */
    noteAppRun(date: string, run: AppRun) {
      if (run === "running") seenRunning.add(date);
      else if (run !== null && !runVersions.has(`${date} ${run.run}`)) runVersions.set(`${date} ${run.run}`, run.version);
    },

    /** 206: app đã bỏ dấu "chưa rõ" của các dòng (không tăng phiên bản). */
    confirmed(ids: readonly number[]) {
      markSeq += 1;
      for (const id of ids) confirmations.set(id, markSeq);
      const undo = state.undo;
      const patched = undo?.kind === "delete" && typeof undo.id === "number" && ids.includes(undo.id) ? { ...undo, marks: { ...undo.marks, uncertain: false } } : undo;
      apply({ type: "confirmed", ids }, { undo: patched });
    },

    edit(key: string, field: RowField, value: string) {
      // Gõ ở ô mã huỷ hẹn giờ của ô trước: giữ lại để rời ô vẫn lưu.
      if (field === "ticket" && (idleTimer !== null || batchTimer !== null)) held = true;
      clearBatch();
      clearIdle();
      apply({ type: "edit", key, field, value }, { undo: null, failure: null, dropped: null });
      if (field !== "ticket")
        idleTimer = setTimeout(() => {
          idleTimer = null;
          trigger("idle");
        }, IDLE_SAVE_MS);
    },
    blurDuration: (key: string) => apply({ type: "blur", key }),
    focusTicket(key: string) {
      ticketFocus = key;
    },
    blurTicket() {
      const key = ticketFocus;
      leaveTicket();
      clearBlur();
      // Rời ô mà không đổi mã và không hoãn gì thì để lần "ngừng gõ" lo.
      const row = key === null ? undefined : rowOf(key);
      if (!held && (row === undefined || row.ticket === (row.saved?.ticket ?? ""))) return;
      // Đợi một nhịp: rời ô vì bấm một nút thì việc của nút đó chạy trước.
      blurTimer = setTimeout(() => trigger("blur"), 0);
    },

    /** Nút bút: mở dòng, bấm lại thì đóng. */
    toggle(key: string) {
      if (state.openKey === key) return close();
      openRow(key, "ticket", false);
      trigger("commit");
    },
    close,
    add() {
      if (state.board.rows.length >= MAX_ENTRIES_PER_DAY) return;
      closeOpen();
      apply({ type: "add" }, { undo: null, failure: null, dropped: null });
      const row = state.board.rows[state.board.rows.length - 1]!;
      openRow(row.key, "ticket", true);
      trigger("commit");
    },
    remove(key: string) {
      const row = rowOf(key);
      if (row === undefined) return;
      const index = indexOf(key);
      if (state.openKey === key) {
        opened = null;
        leaveTicket();
      } else rebase();
      const undo: UndoStep | null = isBlankNew(row) || state.board.conflict !== null ? null : { kind: "delete", id: row.id, index, no: index + 1, text: textOf(row), marks: { held: row.held === true, uncertain: row.uncertain === true, uncertainTicket: row.uncertainTicket ?? null }, was: row.id ?? row.was ?? null };
      apply({ type: "remove", key }, { openKey: state.openKey === key ? null : state.openKey, undo, failure: null, dropped: null });
      if (undo !== null) say({ kind: "deleted", no: index + 1 });
      const next = state.board.rows[index] ?? state.board.rows[index - 1];
      focusOn(next === undefined ? { field: "add" } : { key: next.key, field: next.key === state.openKey ? "ticket" : "pen" });
      trigger("commit");
    },
    undo() {
      const step = state.undo;
      if (step === null) return;
      let key: string;
      if (step.kind === "edit") {
        key = step.key;
        if (state.openKey === key) closeOpen();
        apply({ type: "revert", key, text: step.before }, { undo: null, failure: null });
      } else {
        apply({ type: "restore", index: step.index, text: step.text, ...(step.marks === undefined ? {} : { marks: step.marks }), ...(step.was === undefined ? {} : { was: step.was }) }, { undo: null, failure: null });
        key = state.board.rows[step.index]!.key;
        rebase();
      }
      say({ kind: "undone", step });
      focusOn({ key, field: "pen" }, true);
      trigger("commit");
    },

    setChatPending(chatPending: boolean) {
      if (chatPending === state.chatPending) return;
      set({ chatPending });
      if (!chatPending) trigger("idle");
    },

    retry() {
      set({ failure: null, alert: null });
      trigger("commit");
    },
    goToProblem,
    reveal,

    /**
     * Lưu hết rồi mới làm tiếp (Log, Chuyển ngày, đổi ngày, Gửi, rời trang). `false` = không lưu được: dừng, dòng sai tự mở và focus đúng
     * ô (`show`). Đang bận một lần khác: nút trả `false` để bấm hai lần không làm hai lần; rời trang (`show = false`) thì đợi lần đó.
     * `waitTicket` (lượt chat bảo log, không có cú bấm nào làm rời ô): đang gõ dở mã thì đợi rời ô rồi mới lưu và làm tiếp.
     */
    async flush(want: SaveWant | null, show = true, waitTicket = false, quiet = false): Promise<boolean> {
      if (waitTicket && typingTicket()) {
        const date = state.board.date;
        // Đợi ngoài `flushing`: rời trang trong lúc này không được kẹt theo.
        await new Promise<void>((resume) => ticketWaiters.push(resume));
        if (stopped || state.board.date !== date) return false;
      }
      if (flushing !== null) {
        if (show) return false;
        await flushing;
      }
      const run = flushAll(want, show, quiet);
      flushing = run;
      try {
        return await run;
      } finally {
        if (flushing === run) flushing = null;
      }
    },
  };
}

export type DraftSession = ReturnType<typeof createDraftSession>;

/** Id của dòng theo khoá (dòng vừa được lưu có id mới mà khoá không đổi). */
export const entryIdOf = (state: SessionState, key: string): number | null => state.board.rows.find((r) => r.key === key)?.id ?? null;
