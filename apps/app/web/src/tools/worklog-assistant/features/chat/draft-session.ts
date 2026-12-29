import type { DraftDayDto, DraftDayPayload, SaveDraftOutcome } from "./api.ts";
import {
  boardProblem,
  boardReducer,
  initialBoard,
  isBlankNew,
  isBlankText,
  isDirty,
  MAX_ENTRIES_PER_DAY,
  payloadOf,
  sameDay,
  sameText,
  textOf,
  type BoardAction,
  type BoardProblem,
  type BoardState,
  type RowField,
  type RowText,
} from "./board-logic.ts";

/**
 * Bộ điều phối của bảng nháp (201 D-8): giữ form, dòng đang mở, Hoàn tác và việc tự lưu. Thuần (nhận hàm `put`, dùng `setTimeout`), đọc
 * được đồng bộ để quyết lúc nào gửi: `PUT` ghi cả ngày nên mỗi lúc một request, request sau dùng phiên bản mới nhất.
 */

export const IDLE_SAVE_MS = 1500;
export const SAVING_SHOWN_AFTER_MS = 400;

/** Nút đang đợi lưu xong: quyết chữ "Chưa log" / "Chưa chuyển". */
export type SaveWant = "log" | "move";

export type SaveFailure =
  | { readonly kind: "problem"; readonly problem: BoardProblem; readonly want: SaveWant | null }
  | { readonly kind: "app" | "batch"; readonly want: SaveWant | null };

export type UndoStep =
  | { readonly kind: "edit"; readonly key: string; readonly no: number; readonly before: RowText }
  | { readonly kind: "delete"; readonly index: number; readonly no: number; readonly text: RowText };

export type FocusTarget = { readonly key: string; readonly field: RowField | "pen" } | { readonly field: "add" };

/** Câu cho trình đọc màn hình; `seq` đổi thì đọc lại kể cả khi câu như cũ. */
export type Announcement =
  | { readonly kind: "deleted"; readonly no: number }
  | { readonly kind: "undone"; readonly step: UndoStep }
  | { readonly kind: "recovered" };

export interface SessionState {
  readonly board: BoardState;
  readonly openKey: string | null;
  readonly saving: boolean;
  /** Lưu lâu (hoặc có nút đang đợi): hiện "Đang lưu…". */
  readonly slow: boolean;
  readonly failure: SaveFailure | null;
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
  failure: null,
  savedAt: null,
  want: null,
  chatPending: false,
  undo: null,
  focus: null,
  announce: null,
};

export interface SessionDeps {
  readonly put: (date: string, payload: DraftDayPayload) => Promise<SaveDraftOutcome>;
  /** `PUT` 200: cập nhật cache nháp và nhắc còn nháp. */
  readonly onSaved: (date: string, day: DraftDayDto) => void;
}

/** `idle` = ngừng gõ; `commit` = đóng, thêm, xoá, hoàn tác, thử lại; `blur` = vừa rời ô mã ticket. */
type Trigger = "idle" | "commit" | "blur";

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
  /** Chữ của dòng lúc mở, để biết đóng dòng có gì để hoàn tác. */
  let opened: { readonly key: string; readonly text: RowText } | null = null;
  let flushing: Promise<boolean> | null = null;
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
  const clearBlur = () => {
    if (blurTimer !== null) clearTimeout(blurTimer);
    blurTimer = null;
  };
  const fail = (failure: SaveFailure, patch: Partial<SessionState> = {}) => {
    broken = true;
    set({ ...patch, failure });
  };

  /** Gửi ngay (một request). `true` = lần này lưu được. */
  const send = (want: SaveWant | null): Promise<boolean> => {
    clearIdle();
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
    const run = (async (): Promise<boolean> => {
      let outcome: SaveDraftOutcome;
      try {
        outcome = await deps.put(date, body.payload);
      } catch {
        outcome = { kind: "app_error" };
      }
      clearTimeout(slowTimer);
      inFlight = null;
      if (outcome.kind === "ok") deps.onSaved(date, outcome.day);
      // Đã sang ngày khác hay rời trang: câu trả lời chỉ còn giá trị cho cache.
      if (state.board.date !== date) {
        set({ saving: false, slow: false });
        return outcome.kind === "ok";
      }
      const idle = { saving: false, slow: false } as const;
      switch (outcome.kind) {
        case "ok":
          apply({ type: "merge", day: outcome.day, sent: body.sent, openKey: state.openKey }, { ...idle, failure: null, savedAt: Date.now() });
          if (broken) {
            broken = false;
            say({ kind: "recovered" });
          }
          if (again) trigger("idle");
          return true;
        case "invalid_draft": {
          apply({ type: "invalid", sent: body.sent, issues: outcome.issues }, idle);
          const problem = boardProblem(state.board);
          if (problem === null) fail({ kind: "app", want: state.want ?? want });
          else fail({ kind: "problem", problem, want: state.want ?? want });
          return false;
        }
        case "version_conflict":
          apply({ type: "conflict", version: outcome.version }, { ...idle, failure: null, undo: null });
          return false;
        default:
          fail({ kind: outcome.kind === "batch_in_progress" ? "batch" : "app", want: state.want ?? want }, idle);
          return false;
      }
    })();
    inFlight = run;
    return run;
  };

  const trigger = (mode: Trigger): void => {
    if (stopped || state.board.conflict !== null || state.chatPending) return;
    if (!isDirty(state.board)) {
      // Sửa rồi về đúng bản đã lưu: không còn gì để báo lỗi.
      if (state.failure !== null && inFlight === null && boardProblem(state.board) === null) set({ failure: null });
      return;
    }
    // Đang đứng trong ô mã thì chưa lưu gì ("SM-1" gõ dở của "SM-12" vẫn đúng dạng).
    if (mode === "idle" && ticketFocus !== null) {
      held = true;
      return;
    }
    if (ticketFocus !== null) {
      const focused = rowOf(ticketFocus);
      if (focused !== undefined && focused.ticket !== (focused.saved?.ticket ?? "")) return;
    }
    if (inFlight !== null) {
      again = true;
      return;
    }
    // Rời ô không đổi câu "Chưa log" của lần bấm trước đó.
    const want = mode === "blur" && state.failure !== null ? state.failure.want : null;
    void send(want);
  };

  /** Đóng dòng đang mở (không lưu, không đặt focus). Trả `true` khi dòng bị bỏ vì còn trống. */
  const closeOpen = (): boolean => {
    const key = state.openKey;
    if (key === null) return false;
    const row = rowOf(key);
    const before = opened?.key === key ? opened.text : null;
    opened = null;
    ticketFocus = null;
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

  const flushAll = async (want: SaveWant | null, show: boolean): Promise<boolean> => {
    clearIdle();
    clearBlur();
    const date = state.board.date;
    if (want !== null) set({ want, ...(state.saving ? { slow: true } : {}) });
    try {
      for (;;) {
        if (inFlight !== null) {
          await inFlight;
          continue;
        }
        if (state.board.conflict !== null || state.board.date !== date) return false;
        if (!isDirty(state.board)) {
          if (want !== null) set({ undo: null });
          return true;
        }
        if (stopped || !(await send(want))) break;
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
      clearIdle();
      clearBlur();
    },

    /** Bản đọc từ app (mở ngày, focus, sau lượt chat). Form còn thay đổi thì giữ nguyên: lần lưu sau sẽ gặp `409`. */
    adopt(day: DraftDayDto) {
      const { board } = state;
      if (board.date !== day.date) {
        clearIdle();
        clearBlur();
        opened = null;
        ticketFocus = null;
        broken = false;
        apply({ type: "reset", day }, { openKey: null, failure: null, savedAt: null, undo: null, saving: false, slow: false, focus: null, announce: null });
        return;
      }
      if (state.saving || board.conflict !== null || isDirty(board) || sameDay(board.base, day)) return;
      apply({ type: "reset", day }, { failure: null, undo: null });
      if (state.openKey !== null && rowOf(state.openKey) === undefined) set({ openKey: null });
    },
    /** "Tải bản mới nhất" sau `409`: bỏ thay đổi chưa lưu. */
    reload(day: DraftDayDto) {
      clearIdle();
      opened = null;
      ticketFocus = null;
      broken = false;
      set({ board: boardReducer(initialBoard, { type: "reset", day }), openKey: null, failure: null, undo: null, savedAt: null });
    },

    edit(key: string, field: RowField, value: string) {
      clearIdle();
      apply({ type: "edit", key, field, value }, { undo: null, failure: null });
      if (field !== "ticket") idleTimer = setTimeout(() => trigger("idle"), IDLE_SAVE_MS);
    },
    blurDuration: (key: string) => apply({ type: "blur", key }),
    focusTicket(key: string) {
      ticketFocus = key;
    },
    blurTicket() {
      const key = ticketFocus;
      ticketFocus = null;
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
      apply({ type: "add" }, { undo: null, failure: null });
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
        ticketFocus = null;
      }
      const undo: UndoStep | null = isBlankNew(row) || state.board.conflict !== null ? null : { kind: "delete", index, no: index + 1, text: textOf(row) };
      apply({ type: "remove", key }, { openKey: state.openKey === key ? null : state.openKey, undo, failure: null });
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
        apply({ type: "restore", index: step.index, text: step.text }, { undo: null, failure: null });
        key = state.board.rows[step.index]!.key;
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
      set({ failure: null });
      trigger("commit");
    },
    goToProblem,
    reveal,

    /**
     * Lưu hết rồi mới làm tiếp (Log, Chuyển ngày, đổi ngày, Gửi, rời trang). `false` = không lưu được: dừng, dòng sai tự mở và focus đúng
     * ô (`show`). Đang bận một lần khác: nút trả `false` để bấm hai lần không làm hai lần; rời trang (`show = false`) thì đợi lần đó.
     */
    async flush(want: SaveWant | null, show = true): Promise<boolean> {
      if (flushing !== null) {
        if (show) return false;
        await flushing;
      }
      const run = flushAll(want, show);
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
