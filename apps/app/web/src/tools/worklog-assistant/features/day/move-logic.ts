import type { DayRead, MyWorklogDto } from "./api.ts";
import { addDays, dayLabel, formatWorklogDuration, PICKABLE_BACK_DAYS, relativeDayOf, shortDate } from "./day-logic.ts";
import type { MoveOutcome, MoveStop, MoveWarning, RowRefusal } from "./move-api.ts";
import { moveCopy as t } from "./move-copy.ts";

/**
 * Logic thuần của một lô chuyển ngày (204): web gửi tuần tự từng worklog (D-9). Lỗi riêng dòng chạy tiếp, lỗi chung dừng (AC-15, AC-16);
 * dòng chưa rõ chỉ được gửi lại sau khi đã đọc thấy nó còn ở ngày cũ. "Hôm nay" luôn là `today` của server.
 */

export type LineState =
  | { readonly kind: "waiting" | "moving" | "moved" | "not_sent" }
  | { readonly kind: "check"; readonly warnings: readonly MoveWarning[] }
  /** `refusal: null` = dính lỗi chung, chắc chắn chưa đổi: được chuyển lại. */
  | { readonly kind: "failed"; readonly refusal: RowRefusal | null }
  | { readonly kind: "uncertain"; readonly seen: Seen };

/** Đã đọc thấy dòng chưa rõ ở đâu. */
export type Seen = { readonly at: "unread" | "old" | "gone" } | { readonly at: "third"; readonly date: string };

export interface MoveLine {
  /** Bản **trước khi chuyển** (đang có trên màn lúc mở hộp): giữ để người dùng chép lại nếu Jira đổi thêm thứ khác. */
  readonly worklog: MyWorklogDto;
  readonly state: LineState;
}

export interface MoveBatch {
  readonly from: string;
  readonly to: string;
  readonly today: string;
  readonly lines: readonly MoveLine[];
  readonly stop: { readonly issueKey: string; readonly reason: MoveStop } | null;
}

export const newBatch = (worklogs: readonly MyWorklogDto[], from: string, to: string, today: string): MoveBatch => ({
  from,
  to,
  today,
  lines: worklogs.map((worklog) => ({ worklog, state: { kind: "waiting" } })),
  stop: null,
});

const isUnread = (s: LineState): boolean => s.kind === "uncertain" && s.seen.at === "unread";

/** Dừng vì những lỗi này thì chuyển lại cũng hỏng y vậy: phải làm việc khác trước. */
const BLOCKING: readonly MoveStop["kind"][] = ["needs_reentry", "identity_changed", "not_connected", "jira_url_not_set", "invalid"];

export const needsConnect = (stop: MoveStop): boolean => stop.kind === "needs_reentry" || stop.kind === "identity_changed" || stop.kind === "not_connected";

/** Id được chuyển lại: chưa gửi, dính lỗi chung, hoặc chưa rõ mà đã đọc thấy ở ngày cũ. */
export function resendable(batch: MoveBatch): readonly string[] {
  if (batch.stop !== null && BLOCKING.includes(batch.stop.reason.kind)) return [];
  return batch.lines
    .filter(({ state: s }) => s.kind === "not_sent" || (s.kind === "failed" && s.refusal === null) || (s.kind === "uncertain" && s.seen.at === "old"))
    .map((l) => l.worklog.id);
}

/** Xếp lại đúng các dòng được chuyển lại thành "Đang chờ"; các dòng khác giữ nguyên. */
export function requeue(batch: MoveBatch): MoveBatch {
  const ids = new Set(resendable(batch));
  return { ...batch, stop: null, lines: batch.lines.map((l) => (ids.has(l.worklog.id) ? { ...l, state: { kind: "waiting" } } : l)) };
}

export const nextWaiting = (batch: MoveBatch): MyWorklogDto | null => batch.lines.find((l) => l.state.kind === "waiting")?.worklog ?? null;

const setState = (batch: MoveBatch, id: string, state: LineState): MoveBatch => ({
  ...batch,
  lines: batch.lines.map((l) => (l.worklog.id === id ? { ...l, state } : l)),
});

export const markMoving = (batch: MoveBatch, id: string): MoveBatch => setState(batch, id, { kind: "moving" });

function seenAt(jiraDate: string | null, from: string): Seen {
  if (jiraDate === null) return { at: "unread" };
  return jiraDate === from ? { at: "old" } : { at: "third", date: jiraDate };
}

export function applyOutcome(batch: MoveBatch, id: string, outcome: MoveOutcome): MoveBatch {
  if (outcome.kind === "moved") {
    return setState(batch, id, outcome.warnings.length === 0 ? { kind: "moved" } : { kind: "check", warnings: outcome.warnings });
  }
  if (outcome.kind === "refused") return setState(batch, id, { kind: "failed", refusal: outcome.refusal });
  // Server đọc lại thấy đã ở ngày đích thì không còn gì chưa rõ.
  if (outcome.kind === "unsure" && outcome.jiraDate === batch.to) return setState(batch, id, { kind: "moved" });
  const state: LineState = outcome.kind === "stopped" ? { kind: "failed", refusal: null } : { kind: "uncertain", seen: seenAt(outcome.jiraDate, batch.from) };
  const next = setState(batch, id, state);
  const issueKey = batch.lines.find((l) => l.worklog.id === id)?.worklog.issueKey ?? "";
  return {
    ...next,
    stop: { issueKey, reason: outcome.stop },
    lines: next.lines.map((l) => (l.state.kind === "waiting" ? { ...l, state: { kind: "not_sent" } } : l)),
  };
}

export const hasUnread = (batch: MoveBatch): boolean => batch.lines.some((l) => isUnread(l.state));

/** Lỗi chung cho phép tự đọc lại ngay; `move_in_progress` thì chờ người dùng bấm (lần trước có thể vẫn đang đổi). */
export const autoRereads = (batch: MoveBatch): boolean => hasUnread(batch) && batch.stop?.reason.kind !== "move_in_progress";

/** Phần Jira đã đổi so với bản trước khi chuyển (AC-11), như server soát lúc chuyển. */
function changesOf(before: MyWorklogDto, after: MyWorklogDto): readonly MoveWarning[] {
  const warnings: MoveWarning[] = [];
  if (after.timeSpentSeconds !== before.timeSpentSeconds) warnings.push("check_time");
  if ((after.description ?? "") !== (before.description ?? "")) warnings.push("check_description");
  return warnings;
}

/**
 * Áp kết quả đọc cả hai ngày lên các dòng chưa đọc được. `by: "user"` đọc xong hết thì câu lỗi chung ở đầu mất (lý do đã nằm ở dòng);
 * tự đọc mà thấy đã chuyển thì câu "chưa rõ" cũng mất.
 */
export function applyReread(batch: MoveBatch, reads: { readonly from: DayRead; readonly to: DayRead }, by: "auto" | "user"): MoveBatch {
  const has = (read: DayRead, id: string): boolean | null => (read.kind === "ok" ? read.day.worklogs.some((w) => w.id === id) : null);
  let found = false;
  const lines = batch.lines.map((l): MoveLine => {
    if (!isUnread(l.state)) return l;
    const there = reads.to.kind === "ok" ? reads.to.day.worklogs.find((w) => w.id === l.worklog.id) : undefined;
    const atTo = has(reads.to, l.worklog.id);
    const atFrom = has(reads.from, l.worklog.id);
    if (there !== undefined) {
      found = true;
      const warnings = changesOf(l.worklog, there);
      return { ...l, state: warnings.length === 0 ? { kind: "moved" } : { kind: "check", warnings } };
    }
    if (atFrom === true) return { ...l, state: { kind: "uncertain", seen: { at: "old" } } };
    if (atTo === false && atFrom === false) return { ...l, state: { kind: "uncertain", seen: { at: "gone" } } };
    return l;
  });
  const next = { ...batch, lines };
  const stale = batch.stop !== null && ["lost", "uncertain", "move_in_progress"].includes(batch.stop.reason.kind);
  return stale && !hasUnread(next) && (by === "user" || found) ? { ...next, stop: null } : next;
}

const isMoved = (l: MoveLine): boolean => l.state.kind === "moved" || l.state.kind === "check";

export const movedLines = (batch: MoveBatch): readonly MoveLine[] => batch.lines.filter(isMoved);

/** Mọi dòng đã chuyển và không có gì phải xem lại: hộp tự đóng. */
export const allDone = (batch: MoveBatch): boolean => batch.lines.every((l) => l.state.kind === "moved");

/** Đang hiện bản cũ: chỉ nút Đóng được đóng hộp. */
export const hasOldCopy = (batch: MoveBatch): boolean => batch.lines.some((l) => l.state.kind === "check");

export interface MovedSummary {
  readonly ids: readonly string[];
  readonly seconds: number;
  readonly to: string;
  readonly today: string;
}

export function movedSummary(batch: MoveBatch): MovedSummary {
  const moved = movedLines(batch);
  return { ids: moved.map((l) => l.worklog.id), seconds: moved.reduce((s, l) => s + l.worklog.timeSpentSeconds, 0), to: batch.to, today: batch.today };
}

export interface Leftover {
  readonly ids: readonly string[];
  /** Trong số đó, dòng đang mang nhãn "Chưa rõ". */
  readonly unsure: readonly string[];
}

/** Đã biết là không còn ở ngày này: bị xoá hay đang ở ngày khác. */
const isElsewhere = (s: LineState): boolean =>
  (s.kind === "failed" && (s.refusal?.kind === "worklog_not_found" || s.refusal?.kind === "worklog_changed")) ||
  (s.kind === "uncertain" && (s.seen.at === "gone" || s.seen.at === "third"));

/** Dòng chưa xong của lô, để câu xanh nhắc sau khi đóng màn kết quả. */
export function leftoverOf(batch: MoveBatch): Leftover {
  const left = batch.lines.filter((l) => !isMoved(l) && !isElsewhere(l.state));
  return { ids: left.map((l) => l.worklog.id), unsure: left.filter((l) => l.state.kind === "uncertain").map((l) => l.worklog.id) };
}

/** Chỉ nói về dòng còn trên trang và còn được chọn (`selected`). */
export function leftoverSentence({ ids, unsure }: Leftover, selected: readonly string[]): string | null {
  const still = ids.filter((id) => selected.includes(id));
  if (still.length === 0) return null;
  return t.left(still.length, still.some((id) => unsure.includes(id)));
}

// ---- Tên ngày ----

/** "Thứ Sáu, 25/12", thêm năm khi khác năm hiện tại. */
export function weekdayDate(date: string, today: string): string {
  const full = dayLabel(date);
  return date.slice(0, 4) === today.slice(0, 4) ? full.slice(0, -5) : full;
}

/** Tên ngày giữa câu: "hôm qua, 28/12", còn lại "Thứ Ba, 22/12". */
export function dayPhrase(date: string, today: string): string {
  const relative = relativeDayOf(date, today);
  return relative === null ? weekdayDate(date, today) : `${t.relativeLower[relative]}, ${shortDate(date)}`;
}

/** Chủ ngữ của câu về ngày đích: "hôm nay", "hôm qua", "ngày này". */
export function targetWord(date: string, today: string): string {
  const relative = relativeDayOf(date, today);
  return relative === null ? t.thisDay : t.relativeLower[relative];
}

const fullDate = (date: string): string => `${shortDate(date)}/${date.slice(0, 4)}`;

// ---- Chọn ngày ----

export interface PickedDay {
  readonly min: string;
  readonly error: string | null;
  /** Ngày gửi được; `null` = chưa chọn hoặc sai. */
  readonly date: string | null;
  readonly hint: string;
}

export function pickedMoveDay(value: string, from: string, today: string): PickedDay {
  const min = addDays(today, -PICKABLE_BACK_DAYS);
  const hint = t.rangeHint(fullDate(min));
  if (value === "") return { min, hint, error: null, date: null };
  if (value < min || value > today) return { min, hint, error: t.outOfRange(fullDate(min), fullDate(today)), date: null };
  if (value === from) return { min, hint, error: t.sameDay, date: null };
  return { min, hint, error: null, date: value };
}

// ---- Soát ngày đích ----

export type HintKind = "same" | "overlap" | "ticket";

export interface LineHint {
  readonly kind: HintKind;
  readonly text: string;
}

const minutesOf = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const hmOf = (minutes: number): string => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const span = (w: MyWorklogDto) => {
  const start = minutesOf(w.startTime);
  return { start, end: start + Math.floor(w.timeSpentSeconds / 60) };
};

/** Mỗi dòng tối đa một nhắc, ưu tiên: giống hệt (cùng ticket, số giờ, mô tả), chồng giờ, cùng ticket. */
export function lineHint(line: MyWorklogDto, target: readonly MyWorklogDto[], day: string): LineHint | null {
  const sameTicket = target.filter((w) => w.issueKey === line.issueKey);
  const twin = sameTicket.find((w) => w.timeSpentSeconds === line.timeSpentSeconds && (w.description ?? "") === (line.description ?? ""));
  if (twin !== undefined) return { kind: "same", text: t.hint.same(day, twin.startTime) };
  const mine = span(line);
  const clash = target.filter((w) => span(w).start < mine.end && mine.start < span(w).end);
  const first = clash[0];
  if (first !== undefined) {
    const { start, end } = span(first);
    return { kind: "overlap", text: clash.length === 1 ? t.hint.overlap(first.issueKey, hmOf(start), hmOf(end)) : t.hint.overlapMany(first.issueKey, clash.length - 1) };
  }
  if (sameTicket.length === 0) return null;
  return { kind: "ticket", text: t.hint.ticket(day, line.issueKey, formatWorklogDuration(sameTicket.reduce((s, w) => s + w.timeSpentSeconds, 0))) };
}

export type TargetView =
  | { readonly kind: "reading" | "unreadable"; readonly text: string }
  | { readonly kind: "ok"; readonly text: string; readonly total: string; readonly same: string | null };

export interface TargetCheck {
  readonly view: TargetView;
  readonly hints: ReadonlyMap<string, LineHint>;
}

/** Khối ngày đích và nhắc ở dòng. `read` vắng = đang đọc. */
export function targetCheck(lines: readonly MyWorklogDto[], read: DayRead | undefined, to: string, today: string): TargetCheck {
  const day = targetWord(to, today);
  const hints = new Map<string, LineHint>();
  if (read === undefined) return { view: { kind: "reading", text: t.target.reading(day) }, hints };
  if (read.kind !== "ok") return { view: { kind: "unreadable", text: t.target.unreadable(day) }, hints };
  const selected = new Set(lines.map((l) => l.id));
  const there = read.day.worklogs.filter((w) => !selected.has(w.id));
  for (const line of lines) {
    const hint = lineHint(line, there, day);
    if (hint !== null) hints.set(line.id, hint);
  }
  const existing = there.reduce((s, w) => s + w.timeSpentSeconds, 0);
  const moving = lines.reduce((s, l) => s + l.timeSpentSeconds, 0);
  const same = [...hints.values()].filter((h) => h.kind === "same").length;
  return {
    view: {
      kind: "ok",
      text: there.length === 0 ? t.target.empty(day) : t.target.existing(day, there.length, formatWorklogDuration(existing)),
      total: formatWorklogDuration(existing + moving),
      same: same === 0 ? null : t.target.same(same),
    },
    hints,
  };
}

// ---- Dòng và đầu hộp ----

export type LineStatus = LineState["kind"];

export interface OldCopyView {
  /** `null` = phần này Jira không đổi nên không hiện. */
  readonly duration: string | null;
  readonly description: { readonly text: string; readonly truncated: boolean } | null;
}

export interface LineView {
  readonly status: string;
  readonly tone: "neutral" | "accent" | "ok" | "warning" | "failed";
  readonly reason: string | null;
  /** Có link mở ticket trên Jira. */
  readonly jira: boolean;
  /** Ngày của link "Xem ngày". */
  readonly go: string | null;
  readonly old: OldCopyView | null;
}

const TONE: Record<LineStatus, LineView["tone"]> = {
  waiting: "neutral",
  moving: "accent",
  moved: "ok",
  check: "warning",
  failed: "failed",
  uncertain: "warning",
  not_sent: "neutral",
};

/** Server giữ tối đa chừng này điểm mã rồi thêm "…" (`worklogDescriptionOf`). */
const DESCRIPTION_MAX = 1000;

function refusalText(refusal: RowRefusal, today: string): string {
  switch (refusal.kind) {
    case "rejected":
    case "forbidden":
    case "not_found":
      if (refusal.messages.length > 0) return t.reason.jiraSays(refusal.messages.join(" "));
      return refusal.kind === "rejected" ? t.reason.rejected : t.reason.forbidden;
    case "worklog_changed":
      return t.reason.worklog_changed(weekdayDate(refusal.date, today));
    default:
      return t.reason[refusal.kind];
  }
}

export function lineView({ worklog, state }: MoveLine, from: string, today: string): LineView {
  const base: LineView = { status: t.status[state.kind], tone: TONE[state.kind], reason: null, jira: false, go: null, old: null };
  if (state.kind === "check") {
    const time = state.warnings.includes("check_time");
    const text = state.warnings.includes("check_description");
    const description = worklog.description ?? "";
    return {
      ...base,
      reason: t.reason.changed(time && text ? t.reason.changedBoth : time ? t.reason.changedTime : t.reason.changedDescription),
      jira: true,
      old: {
        duration: time ? formatWorklogDuration(worklog.timeSpentSeconds) : null,
        description: text ? { text: description, truncated: [...description].length > DESCRIPTION_MAX } : null,
      },
    };
  }
  if (state.kind === "failed" && state.refusal !== null) {
    const go = state.refusal.kind === "worklog_changed" ? state.refusal.date : null;
    return { ...base, reason: refusalText(state.refusal, today), jira: go === null, go };
  }
  if (state.kind !== "uncertain") return base;
  const { seen } = state;
  if (seen.at === "third") return { ...base, reason: t.reason.third(weekdayDate(seen.date, today)), go: seen.date };
  return { ...base, reason: seen.at === "old" ? t.reason.old(dayPhrase(from, today)) : seen.at === "gone" ? t.reason.gone : t.reason.unread, jira: true };
}

export interface StopView {
  readonly title: string;
  readonly body: string;
}

export function stopView({ issueKey, reason }: NonNullable<MoveBatch["stop"]>): StopView {
  const s = t.stop;
  const at = (body: string): StopView => ({ title: s.title(issueKey), body });
  const jira = (messages: readonly string[], fallback: string): StopView => at(messages.length > 0 ? t.reason.jiraSays(messages.join(" ")) : fallback);
  switch (reason.kind) {
    case "unreachable":
      return jira(reason.jira, s.unreachable);
    case "redirect":
    case "not_jira":
      return jira(reason.jira, s.address);
    case "http":
      return jira(reason.jira, s.http(reason.status));
    case "uncertain":
      return at(reason.status === undefined ? s.cut : s.http(reason.status));
    case "lost":
      return at(s.lost);
    case "move_in_progress":
      return at(s.busy);
    case "invalid":
      return at(s.invalid);
    case "needs_reentry":
    case "identity_changed":
    case "not_connected":
    case "jira_url_not_set":
      return s[reason.kind];
  }
}

export function resultTitle(batch: MoveBatch): string {
  const moved = movedLines(batch).length;
  if (moved > 0) return t.titleResult.moved(moved, batch.lines.length, dayPhrase(batch.to, batch.today));
  if (batch.lines.some((l) => l.state.kind === "uncertain")) return t.titleResult.unsure;
  return batch.lines.length === 1 ? t.titleResult.noneOfOne : t.titleResult.noneOfMany;
}

export type MainAction = { readonly kind: "reread" } | { readonly kind: "retry"; readonly count: number } | { readonly kind: "connect" } | null;

/** Nút chính của màn kết quả, theo thứ tự ưu tiên: Đọc lại, Chuyển lại, Mở trang Kết nối Jira. */
export function mainAction(batch: MoveBatch): MainAction {
  if (hasUnread(batch)) return { kind: "reread" };
  const count = resendable(batch).length;
  if (count > 0) return { kind: "retry", count };
  return batch.stop !== null && needsConnect(batch.stop.reason) ? { kind: "connect" } : null;
}
