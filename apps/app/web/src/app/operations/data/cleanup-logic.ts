/** Luật chọn câu của khối "Tự dọn dữ liệu cũ" và hộp xem trước (230, mục UI). Thuần. */
import { scanTimeOnDay } from "../../../tools/translator/shared/board-scan.ts";
import type { CleanupPreviewDto, CleanupViewDto, KeptReason } from "./cleanup-api.ts";
import { cleanupCopy as copy } from "./cleanup-copy.ts";
import { sizeText } from "./data-logic.ts";

const count = new Intl.NumberFormat("vi-VN");
export const countText = (n: number): string => count.format(n);

export type DaysCheck = { readonly kind: "ok"; readonly days: number } | { readonly kind: "error"; readonly text: string };

/** `current`: số ngày đang bật, `null` khi đang tắt. */
export function checkDays(text: string, current: number | null, { min, max }: { readonly min: number; readonly max: number }): DaysCheck {
  const trimmed = text.trim();
  const days = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
  if (!(days >= min && days <= max)) return { kind: "error", text: copy.badDays(min, max) };
  return days === current ? { kind: "error", text: copy.sameDays(days) } : { kind: "ok", days };
}

export type DialogKind = "enable" | "lower" | "cache";

/** Hộp cần mở khi đổi từ `current` sang `days`; `null`: tăng số ngày, đổi thẳng. */
export const dialogKind = (current: number | null, days: number): DialogKind | null => (current === null ? "enable" : days < current ? "lower" : null);

export function dialogTitle(kind: DialogKind, days: number, from: number | null): string {
  if (kind === "lower") return copy.box.title.lower(days, from ?? days);
  return kind === "cache" ? copy.box.title.cache() : copy.box.title.enable(days);
}

export type Saved = DialogKind | "raise" | "off";

export function savedText(saved: Saved, days: number): string {
  if (saved === "enable") return copy.result.enabled(days);
  if (saved === "lower" || saved === "raise") return copy.result.changed(days);
  return saved === "cache" ? copy.result.cache : copy.result.off;
}

/** "N issue (…) và M đoạn…", vế bằng 0 thì bỏ; `null` khi cả hai bằng 0. */
function amountText(issues: number, bytes: number, entries: number, cacheBytes: number): string | null {
  const parts = [
    issues > 0 ? copy.parts.issues(countText(issues), sizeText(bytes)) : null,
    entries > 0 ? copy.parts.cache(countText(entries), sizeText(cacheBytes)) : null,
  ].filter((p) => p !== null);
  return parts.length === 0 ? null : parts.join(copy.parts.join);
}

export function summaryLine({ issues, bytes, cache }: CleanupPreviewDto): string {
  const what = amountText(issues.length, bytes, cache.entries, cache.bytes);
  return what === null ? copy.box.nothing : copy.box.now(what);
}

export function askGitHubText({ issues }: CleanupPreviewDto): string | null {
  const ask = issues.filter((i) => i.askGitHub).length;
  return ask === 0 ? null : copy.box.askGitHub(countText(ask));
}

const keptTotal = (kept: CleanupPreviewDto["kept"]): number => Object.values(kept).reduce((sum, n) => sum + n, 0);

export function noIssuesText({ issues, kept, afterDays }: CleanupPreviewDto): string | null {
  if (issues.length > 0) return null;
  const total = keptTotal(kept);
  return total === 0 ? copy.box.noIssues(afterDays) : copy.box.allKept(countText(total), afterDays);
}

export interface KeptRow {
  readonly reason: KeptReason;
  readonly label: string;
  readonly count: string;
  readonly note: string | null;
}

export function keptRows({ kept, afterDays }: CleanupPreviewDto): { readonly title: string; readonly rows: readonly KeptRow[] } {
  const labels = copy.box.reasons(afterDays);
  // Thứ tự của `labels` giữ nguyên giữa các lý do bằng số nhau.
  const rows = (Object.keys(labels) as KeptReason[])
    .filter((reason) => kept[reason] > 0)
    .sort((a, b) => kept[b] - kept[a])
    .map((reason) => ({ reason, label: labels[reason], count: countText(kept[reason]), note: reason === "involved" ? copy.box.involvedNote : null }));
  return { title: copy.box.keptTitle(countText(keptTotal(kept))), rows };
}

export const LIST_PAGE_SIZE = 100;

/** Chỉ dựng dòng của trang đang xem (`page` đếm từ 0). */
export function issueListPage<T>(items: readonly T[], page: number): { readonly page: number; readonly pages: number; readonly items: readonly T[] } {
  const pages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
  const shown = Math.min(Math.max(0, page), pages - 1);
  return { page: shown, pages, items: items.slice(shown * LIST_PAGE_SIZE, (shown + 1) * LIST_PAGE_SIZE) };
}

export function stateView({ rule, running }: CleanupViewDto) {
  if (rule === null) return { state: "off" as const, badge: copy.off.badge, text: copy.off.state };
  const text = rule.includesCache ? copy.on.rule(rule.afterDays) : copy.on.ruleNoCache(rule.afterDays);
  return running ? { state: "running" as const, badge: copy.on.runningBadge, text } : { state: "on" as const, badge: copy.on.badge, text };
}

export interface RunView {
  readonly result: "done" | "empty" | "none" | "partial" | "running";
  /** Lượt dở: câu chưa gồm link "trang Tình trạng" ở cuối. */
  readonly text: string;
}

/** `null` khi đang tắt. */
export function runView({ rule, running, lastRun }: CleanupViewDto, now: Date = new Date()): RunView | null {
  if (rule === null) return null;
  if (running) return { result: "running", text: copy.run.running };
  if (lastRun === null) return { result: "none", text: copy.run.none };
  const at = scanTimeOnDay(lastRun.startedAt, now);
  const what = amountText(lastRun.cleaned, lastRun.bytes, lastRun.cacheEntries, lastRun.cacheBytes);
  const unconfirmed = lastRun.unconfirmed > 0 ? copy.run.unconfirmed(countText(lastRun.unconfirmed)) : null;
  const join = (...lines: readonly (string | null)[]): string => lines.filter((l) => l !== null).join(" ");
  if (lastRun.githubFailed !== null) {
    return { result: "partial", text: join(copy.run.partialStart(at), what === null ? null : copy.run.partialDone(what), unconfirmed, copy.run.partialRest) };
  }
  return what === null ? { result: "empty", text: unconfirmed === null ? copy.run.empty(at) : join(copy.run.nothingCleaned(at), unconfirmed) } : { result: "done", text: join(copy.run.done(at, what), unconfirmed) };
}
