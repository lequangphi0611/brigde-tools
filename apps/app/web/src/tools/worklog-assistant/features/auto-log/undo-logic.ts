import { parseAutoLogResult, type AutoLogResultDto } from "../../shared/auto-log-result.ts";
import { shortDayLabel, minutesText } from "./result-parts.ts";
import { undoCopy as t } from "./undo-copy.ts";

/** Logic thuần của hộp hoàn tác (207): đọc phản hồi của `POST …/results/undo` và mọi câu của hộp. */

export interface UndoTarget {
  readonly resultId: number;
  readonly date: string;
  readonly loggedLines: number;
  readonly undoneLines: number;
  /** Số worklog server còn thử, kể cả dòng chưa rõ. */
  readonly openLines: number;
  /** Không còn đủ mọi dòng để thử, hay còn lệnh xoá chưa rõ: hỏi là hoàn tác phần còn lại. */
  readonly rest: boolean;
  /** Không đọc được kết quả nên không biết gì để hỏi: hộp mở thẳng ở trạng thái lỗi. */
  readonly failed?: true;
}

export function targetOf(r: AutoLogResultDto): UndoTarget {
  const undoneLines = r.undo?.undoneLines ?? 0;
  return { resultId: r.id, date: r.date, loggedLines: r.loggedLines, undoneLines, openLines: r.undo?.openLines ?? 0, rest: r.undo !== null && (r.undo.openLines < r.loggedLines || r.undo.uncertainLines > 0) };
}

export function confirmView(target: UndoTarget): { readonly title: string; readonly action: string } {
  return target.rest
    ? { title: t.restTitle, action: t.confirmRest(target.openLines) }
    : { title: t.confirmTitle(shortDayLabel(target.date)), action: t.confirmAll(target.loggedLines) };
}

const STATUSES = ["undone", "kept", "failed", "uncertain", "not_attempted"] as const;
const STOPS = ["unauthorized", "unreachable", "uncertain", "deadline", "storage"] as const;

export interface UndoLine {
  readonly issueKey: string;
  readonly date: string;
  readonly minutes: number;
  readonly description: string;
  readonly issueUrl: string;
  readonly status: (typeof STATUSES)[number];
  readonly reason?: unknown;
  readonly error?: unknown;
}

export interface UndoResponse {
  readonly results: readonly UndoLine[];
  readonly stopped: (typeof STOPS)[number] | null;
  readonly result: AutoLogResultDto | null;
}

/** `refused` = app trả mã lỗi; `lost` = không biết app đã làm gì (mất kết nối, thân 200 hỏng). */
export type UndoOutcome =
  | { readonly kind: "done"; readonly response: UndoResponse }
  | { readonly kind: "refused"; readonly error: string; readonly reason?: unknown; readonly check?: unknown }
  | { readonly kind: "lost" };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** Chỉ kiểm thứ quyết định màn nói gì; còn lại là chữ để hiện. */
const isLine = (x: unknown): x is UndoLine => isObject(x) && typeof x.issueKey === "string" && typeof x.date === "string" && (STATUSES as readonly unknown[]).includes(x.status);

export function parseUndo(status: number, json: unknown): UndoOutcome {
  const body = isObject(json) ? json : {};
  if (status !== 200) return { kind: "refused", error: typeof body.error === "string" ? body.error : "", reason: body.reason, check: body.check };
  const { results, stopped } = body;
  if (!Array.isArray(results) || !results.every(isLine) || !(stopped === null || (STOPS as readonly unknown[]).includes(stopped))) return { kind: "lost" };
  return { kind: "done", response: { results, stopped: stopped as UndoResponse["stopped"], result: parseAutoLogResult(body.result) } };
}

/** App có thể đã đổi Jira hay nháp, hoặc dữ liệu trên màn đã cũ: trang đọc lại cả worklog của ngày. */
export const mayHaveChanged = (o: UndoOutcome): boolean => o.kind !== "refused" || ["", "internal", "nothing_to_undo", "result_not_found"].includes(o.error);

/** Hết sạch: hộp tự đóng. */
export const allUndone = (r: UndoResponse): boolean => r.stopped === null && r.results.every((l) => l.status === "undone");

export interface UndoResultView {
  readonly title: string;
  readonly texts: readonly string[];
  readonly action: "again" | "connect" | null;
  readonly lines: readonly UndoLine[];
}

export function resultView({ results, stopped, result }: UndoResponse, target: UndoTarget): UndoResultView {
  // "Đã hoàn tác" chỉ theo `undone`; tử số là tổng của mọi lần bấm.
  const done = result?.undo?.undoneLines ?? target.undoneLines + results.filter((l) => l.status === "undone").length;
  const of = result?.loggedLines ?? target.loggedLines;
  const unsure = results.filter((l) => l.status === "uncertain");
  const stop = stopped === null || stopped === "uncertain" ? null : t.stops[stopped];
  const texts: string[] = [];
  // Chưa rõ ngay dòng đầu mà còn dòng chưa tới lượt thì vẫn phải nói app đã dừng.
  if (unsure.length > 0 && (done > 0 || (stopped === "uncertain" && results.some((l) => l.status === "not_attempted")))) texts.push(`${t.done(done, of)}${stopped === "uncertain" ? t.halted : ""}.`);
  if (stop !== null) texts.push(stop);
  const first = unsure[0];
  return {
    title: first === undefined ? (done > 0 ? t.done(done, of) : t.none) : unsure.length === 1 ? t.unsureOne(first.issueKey) : t.unsureMany(unsure.length),
    texts,
    action: stopped === null ? null : stopped === "unauthorized" ? "connect" : "again",
    lines: results.filter((l) => l.status !== "undone"),
  };
}

/** Lỗi làm cả lần hoàn tác dừng: câu đã nói ở đầu hộp, không lặp ở dòng. */
const STOP_KINDS: readonly unknown[] = ["unauthorized", "unreachable", "redirect", "not_jira", "storage"];

function failedWhy(error: unknown): string {
  if (!isObject(error)) return "";
  const messages = Array.isArray(error.messages) ? error.messages.filter((m): m is string => typeof m === "string" && m !== "") : [];
  if (messages.length > 0) return t.why.jiraSays(messages.join(" "));
  if (STOP_KINDS.includes(error.kind) || (error.kind === "http" && typeof error.status === "number" && error.status >= 500)) return "";
  return t.why.forbidden;
}

export interface UndoLineView {
  readonly label: string;
  readonly tone: "warning" | "neutral";
  readonly time: string;
  readonly reason: string | undefined;
  /** `""` = để trống. */
  readonly why: string;
}

export function lineView(line: UndoLine): UndoLineView {
  const reason = line.status === "kept" && typeof line.reason === "string" ? line.reason : undefined;
  const view = (label: string, why: string): UndoLineView => ({ label, tone: line.status === "uncertain" ? "warning" : "neutral", time: minutesText(line.minutes), reason, why });
  if (line.status === "uncertain") return view(t.labels.unsure, t.why.uncertain);
  if (reason === "gone") return view(t.labels.gone, t.why.gone);
  if (reason === "changed") return view(t.labels.onJira, t.why.changed);
  if (reason === "draft_full") return view(t.labels.onJira, t.why.draftFull(`${line.date.slice(8)}/${line.date.slice(5, 7)}`));
  return view(t.labels.onJira, line.status === "failed" ? failedWhy(line.error) : "");
}

export interface UndoErrorView {
  readonly title: string;
  readonly text: string;
  /** `look` = chỉ đọc lại kết quả, không gọi hoàn tác. */
  readonly action: "retry" | "connect" | "look" | null;
}

const ERRORS: Readonly<Record<string, readonly [string, ("retry" | "connect")?]>> = {
  batch_in_progress: [t.errors.batch, "retry"],
  needs_reentry: [t.errors.token, "connect"],
  identity_changed: [t.errors.identity, "connect"],
  not_connected: [t.errors.notConnected, "connect"],
  jira_url_not_set: [t.errors.noUrl],
  jira_check_failed: [t.errors.jiraDown, "retry"],
  bad_address: [t.errors.badAddress],
  undo_expired: [t.errors.expired],
  nothing_to_undo: [t.errors.nothing],
  result_not_found: [t.errors.nothing],
};

export function errorView(o: Exclude<UndoOutcome, { readonly kind: "done" }>): UndoErrorView {
  if (o.kind === "lost") return { title: t.lostTitle, text: t.errors.lost, action: "look" };
  const kind = isObject(o.check) ? o.check.kind : undefined;
  const code = o.reason === "identity_changed" ? o.reason : kind === "redirect" || kind === "not_jira" ? "bad_address" : o.error;
  const [text, action] = ERRORS[code] ?? [t.errors.app];
  return { title: t.errorTitle, text, action: action ?? null };
}

/** Dấu của kết quả ngày: đổi thì bảng worklog, tổng và nháp đã cũ. */
export const runKeyOf = (r: AutoLogResultDto | null): string => (r === null ? "" : `${r.id}:${undoKeyOf(r)}`);

/** `run` = có lần tự log mới; `undo` = vẫn lần đó, có dòng vừa hoàn tác hay chưa rõ (tab khác, hay server làm xong muộn). */
export function runChange(before: string | undefined, result: AutoLogResultDto | null): "run" | "undo" | null {
  if (before === undefined || result === null || before === runKeyOf(result)) return null;
  return before.startsWith(`${result.id}:`) ? "undo" : "run";
}

/** Đổi khi có dòng vừa hoàn tác hay chưa rõ: khối "Đã log" của bảng nháp đã cũ (tab khác). */
export const undoKeyOf = (r: Pick<AutoLogResultDto, "undo">): string => `${r.undo?.undoneLines ?? 0}:${r.undo?.uncertainLines ?? 0}`;
