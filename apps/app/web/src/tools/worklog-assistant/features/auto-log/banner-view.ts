import type { AutoLogResultDto } from "../../shared/auto-log-result.ts";
import { resultCopy } from "./result-copy.ts";
import { minutesText, notLoggedWhy, shortDayLabel } from "./result-parts.ts";

/** Câu, mức, lối vào của banner kết quả tự log (206 "UI"). Thuần. */

export interface AutoLogBannerView {
  readonly outcome: string;
  readonly tone: "ok" | "warn";
  readonly text: string;
  readonly link: { readonly label: string; readonly to: "day" | "chat" | "connection"; readonly date: string };
  /** Ngày hoàn tác được từ banner (207): chỉ banner một ngày. */
  readonly undoDate?: string;
  /** Mọi kết quả banner này nói tới: đóng là đóng hết. */
  readonly ids: readonly number[];
}

/** Nháp không còn gì phải làm (kể cả khi còn phải kiểm trên Jira). */
const isDone = (r: AutoLogResultDto): boolean => r.loggedLines > 0 && r.leftLines === 0 && r.uncertainLines === 0;
const isClean = (r: AutoLogResultDto): boolean => isDone(r) && r.checkLines === 0;

function linkOf(r: AutoLogResultDto): AutoLogBannerView["link"] {
  const t = resultCopy.banner;
  if (r.outcome === "connection") return { label: t.reconnect, to: "connection", date: r.date };
  if (r.outcome === "empty_draft") return { label: t.compose, to: "chat", date: r.date };
  return { label: t.view, to: isDone(r) ? "day" : "chat", date: r.date };
}

function sentenceOf(r: AutoLogResultDto): string {
  const t = resultCopy.banner;
  const day = shortDayLabel(r.date);
  if (r.loggedLines === 0 && r.uncertainLines === 0)
    return t.not(day, r.outcome === "empty_draft" ? t.empty(minutesText(r.missingMinutes ?? 0)) : notLoggedWhy(r));
  const parts: string[] = [];
  if (r.uncertainLines > 0) parts.push(t.unsure(r.uncertainLines));
  if (r.leftLines > 0) parts.push(t.left(r.leftLines));
  if (r.checkLines > 0) parts.push(resultCopy.result.checkCount(r.checkLines));
  if (r.loggedLines === 0) return [t.onlyUnsure(day, r.uncertainLines), ...parts.slice(1)].join(", ");
  if (parts.length === 0) parts.push(minutesText(r.loggedMinutes));
  return t.done(r.late, `${day}: ${[t.lines(r.loggedLines), ...parts].join(", ")}`);
}

/** `null` = không có gì để báo. */
export function autoLogBannerOf(results: readonly AutoLogResultDto[]): AutoLogBannerView | null {
  const days = [...results].sort((a, b) => a.date.localeCompare(b.date));
  const [first] = days;
  if (first === undefined) return null;
  const t = resultCopy.banner;
  const ids = days.map((r) => r.id);
  if (days.length === 1) return { outcome: first.outcome, tone: isClean(first) ? "ok" : "warn", text: sentenceOf(first), link: linkOf(first), ids, ...(first.undo?.available === true ? { undoDate: first.date } : {}) };
  const multi = (tone: AutoLogBannerView["tone"], text: string, link: AutoLogBannerView["link"]): AutoLogBannerView => ({ outcome: "multi", tone, text, link, ids });
  if (days.every((r) => r.outcome === "connection")) return multi("warn", t.not(t.days(days.length), resultCopy.why.connection), linkOf(first));
  const open = (r: AutoLogResultDto): AutoLogBannerView["link"] => ({ label: t.view, to: isDone(r) ? "day" : "chat", date: r.date });
  const look = days.filter((r) => !isClean(r));
  if (look[0] === undefined) {
    const total = days.reduce((s, r) => ({ lines: s.lines + r.loggedLines, minutes: s.minutes + r.loggedMinutes }), { lines: 0, minutes: 0 });
    const what = `${t.days(days.length)}: ${t.lines(total.lines)}, ${minutesText(total.minutes)}`;
    return multi("ok", t.done(days.some((r) => r.late), what), open(first));
  }
  return multi("warn", t.look(days.length, look.map((r) => shortDayLabel(r.date)).join(", ")), open(look[0]));
}

/**
 * Id chưa gửi thông báo trình duyệt và chuỗi cần nhớ sau khi gửi. `stored` là chuỗi đã nhớ (JSON mảng số), hỏng thì coi như chưa gửi.
 * Server giữ tối đa 31 ngày chưa đóng nên nhớ 100 id là dư.
 */
export function notifyPlanOf(ids: readonly number[], stored: string | null): { readonly fresh: number[]; readonly next: string } {
  let seen: unknown;
  try {
    seen = JSON.parse(stored ?? "[]");
  } catch {
    seen = [];
  }
  const known: unknown[] = Array.isArray(seen) ? seen : [];
  const fresh = ids.filter((id) => !known.includes(id));
  return { fresh, next: JSON.stringify([...known, ...fresh].slice(-100)) };
}
