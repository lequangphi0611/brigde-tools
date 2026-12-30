import type { AutoLogPreviewDto, AutoLogResultDto, AutoLogScheduleDto, AutoLogState } from "./api.ts";
import { copy } from "./auto-log-copy.ts";
import type { PreviewSnapshot } from "./preview-session.ts";
import { dayName, longWhen, minutesText, remaining, shortWhen, vnParts, weekdayOf } from "./time-logic.ts";

/** Dòng tự log ở bảng nháp và nhãn lý do ở từng dòng (205 mục UI). Thuần. */

/** `data-state`: tên trên màn (`weekday_off` là `day_off`), thêm `checking`, `load_error` do web. */
export type BoardAutoState = Exclude<AutoLogState, "weekday_off" | "unchecked"> | "day_off" | "unchecked" | "checking" | "load_error";

export type BoardAutoAction = "enable" | "connect" | "reconnect" | "rules" | "recheck" | "reload" | "change" | "unhold";

export interface BoardAutoView {
  readonly state: BoardAutoState;
  readonly text: string;
  readonly warn: boolean;
  /** Nút cuối dòng; dòng mở được chi tiết thì không có. */
  readonly action: BoardAutoAction | null;
  /** `null` = không mở chi tiết được. */
  readonly detail: { readonly facts: ReadonlyArray<readonly [string, string]>; readonly holdDay: boolean; readonly settings: boolean } | null;
  readonly outcome?: string;
}

export interface BoardAutoInput {
  readonly schedule: AutoLogScheduleDto | undefined;
  readonly scheduleFailed: boolean;
  readonly preview: PreviewSnapshot;
  /** Phiên bản nháp đang hiện. */
  readonly version: number;
  readonly enableFailed: boolean;
}

const line = (state: BoardAutoState, text: string, action: BoardAutoAction | null = null, warn = false): BoardAutoView => ({ state, text, warn, action, detail: null });

/** Trạng thái không đổi khi nháp đổi phiên bản: bản nhìn trước cũ vẫn nói đúng. */
const ANY_VERSION: ReadonlySet<AutoLogState> = new Set(["off", "weekday_off", "passed", "connection_lost", "no_rules", "running", "waiting_idle", "retrying"]);

export function resultText(result: AutoLogResultDto): string {
  const t = copy.result;
  if (result.undoneLines > 0) return t.undone(result.undoneLines);
  if (result.uncertainLines > 0) return t.uncertain(result.loggedLines, result.uncertainLines);
  if (result.loggedLines > 0) {
    if (result.stopped === "unauthorized") return t.lostConnection(result.loggedLines);
    if (result.checkLines > 0) return t.check(result.loggedLines, result.checkLines);
    const at = result.late ? result.ranAt : result.dueAt;
    const { date, time } = vnParts(at);
    return t.logged(result.late, `${time} ${copy.shortDays[weekdayOf(date) - 1]} ${date.slice(8)}/${date.slice(5, 7)}`, result.loggedLines, minutesText(result.loggedMinutes));
  }
  switch (result.outcome) {
    case "below_threshold":
      return t.not(t.below(minutesText(result.missingMinutes ?? 0)));
    case "empty_draft":
      return t.not(t.empty);
    case "missed":
      return t.not(result.late ? t.missedOff : t.missedBusy);
    case "connection":
      return t.not(t.connection);
    case "jira_error":
      return t.not(t.jira);
    default:
      return t.not(t.left(result.leftLines));
  }
}

function factsOf(preview: AutoLogPreviewDto, at: string): Array<readonly [string, string]> {
  const b = copy.board;
  const left = remaining(at, preview.now);
  const facts: Array<readonly [string, string]> = [
    [b.facts.at, left === null ? longWhen(at) : `${longWhen(at)}, ${left}`],
    [b.facts.into, dayName(preview.date)],
  ];
  if (preview.loggedMinutes !== null && preview.missingMinutes !== null && preview.thresholdMinutes !== null)
    facts.push([b.facts.enough, b.enough(minutesText(preview.loggedMinutes + preview.cleanMinutes), minutesText(preview.thresholdMinutes))]);
  return facts;
}

/** `null` = chưa có gì để nói (đang tải lần đầu). */
export function boardAutoView({ schedule, scheduleFailed, preview: snapshot, version, enableFailed }: BoardAutoInput): BoardAutoView | null {
  const b = copy.board;
  // Bật lỗi: dòng vẫn là "tắt" và khung bật còn đó, kể cả khi lần nhìn trước sau đó cũng không đọc được.
  if (enableFailed && schedule?.enabled === false) return line("off", copy.enableFailed, "enable", true);
  if ((schedule === undefined && scheduleFailed) || snapshot.failed) return line("load_error", copy.loadError, "reload", true);
  const preview = snapshot.preview;
  if (schedule === undefined || preview === null) return null;
  const stale = preview.version !== version && !ANY_VERSION.has(preview.state);
  const { at, today, state } = preview;

  if (!stale) {
    switch (state) {
      case "off":
        // Vừa bật mà bản nhìn trước mới chưa về: đừng nói "tắt".
        if (schedule.enabled) return null;
        if (schedule.connection !== "connected") return line("off", b.notConnected, "connect");
        return line("off", b.off, "enable");
      case "weekday_off":
        return line("day_off", b.dayOff(copy.longDays[weekdayOf(preview.date) - 1]!), "change");
      case "connection_lost":
        return line("connection_lost", b.connectionLost, "reconnect", true);
      case "no_rules":
        return line("no_rules", b.noRules, "rules", true);
      case "all_held":
        return line("all_held", b.allHeld, "unhold");
      case "running":
        return line("running", b.running(preview.plannedLines));
      case "retrying":
        return line("retrying", b.retrying(preview.retryAt === undefined ? "" : vnParts(preview.retryAt).time), null, true);
      case "done":
        return preview.result === undefined ? null : { ...line("done", resultText(preview.result)), outcome: preview.result.outcome };
      case "passed":
        return {
          state: "passed",
          text: b.passed,
          warn: false,
          action: null,
          detail: {
            facts: [...(at === null ? [] : [[b.facts.planned, longWhen(at)] as const]), [b.facts.why, b.passedWhy]],
            holdDay: false,
            settings: true,
          },
        };
      case "waiting_idle":
        return {
          state: "waiting_idle",
          text: b.waiting,
          warn: false,
          action: null,
          detail: { facts: [[b.facts.will, b.waitingWhen], [b.facts.into, dayName(preview.date)]], holdDay: true, settings: false },
        };
    }
  }
  // Giờ hẹn đã tới hay đã qua: không còn nói "Tự log <giờ>" như việc sắp làm.
  if (at === null || Date.parse(at) <= Date.parse(preview.now)) return null;
  const short = shortWhen(at, today);
  const open = (shown: BoardAutoState, text: string, warn = false): BoardAutoView => ({
    state: shown,
    text,
    warn,
    action: null,
    detail: { facts: factsOf(stale ? { ...preview, loggedMinutes: null } : preview, at), holdDay: true, settings: true },
  });
  if (stale) return open("checking", b.checking(short));
  switch (state) {
    case "empty":
      return line("empty", b.atOnly(short));
    case "no_clean_line":
      return open("no_clean_line", b.noCleanLine, true);
    case "below_threshold":
      return open("below_threshold", b.below(minutesText(preview.missingMinutes ?? 0)), true);
    case "unchecked":
      // Lần gọi không `check`, hay đang đọc lại: chỉ là chưa có gì để tính.
      return snapshot.check === "none" || snapshot.pending === "fresh" ? open("checking", b.checking(short)) : line("unchecked", b.unchecked(short), "recheck");
    default:
      return open("ready", b.ready(short, preview.cleanLines, preview.totalLines));
  }
}

export interface StayView {
  readonly codes: string;
  readonly labels: ReadonlyArray<{ readonly text: string; readonly tone: "warning" | "neutral" }>;
}

/**
 * Nhãn lý do ở một dòng: chỉ lý do dòng chưa tự nói (thiếu ticket, giờ, mô tả, ticket không thấy đã hiện sẵn). `reasons` là của bản nhìn
 * trước đã nhận; `held`, `uncertain` theo nháp đang hiện. `dirty`: dòng đã sửa sau lần kiểm, lý do cũ không còn đúng.
 */
export function stayView(input: {
  readonly reasons: readonly string[];
  readonly held: boolean;
  readonly uncertain: boolean;
  readonly dirty: boolean;
  /** Dòng đã có nhãn "Ngoài bộ rule" của riêng nó. */
  readonly outsideShown: boolean;
  /** Chưa có bộ rule: đã nói một câu chung ở dòng tự log, không lặp ở từng dòng. */
  readonly noRules: boolean;
}): StayView | null {
  const codes = new Set(input.dirty ? [] : input.reasons);
  codes.delete("held");
  codes.delete("uncertain");
  if (input.noRules) {
    codes.delete("outside_rules");
    codes.delete("ticket_from_ai_outside");
  }
  if (input.held) codes.add("held");
  if (input.uncertain) codes.add("uncertain");
  const t = copy.stay;
  const labels: Array<StayView["labels"][number]> = [];
  const add = (text: string, tone: "warning" | "neutral" = "warning") => labels.push({ text, tone });
  if (!input.outsideShown && (codes.has("outside_rules") || codes.has("ticket_from_ai_outside"))) add(t.outside_rules);
  if (codes.has("possible_duplicate")) add(t.possible_duplicate);
  if (codes.has("time_overlap")) add(t.time_overlap);
  if (codes.has("uncertain")) add(t.uncertain);
  if (codes.has("held")) add(t.held, "neutral");
  return labels.length === 0 ? null : { codes: [...codes].join(" "), labels };
}
