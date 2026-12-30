import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { copy } from "./day-copy.ts";
import { dayLabel, formatWorklogDuration, isCalendarDay } from "./day-logic.ts";

/** Ngày còn nháp chưa log trong 31 ngày tới hôm nay (192 AC-32, `GET /drafts/pending`): đọc DB của app, không gọi Jira. */
export interface PendingDraftsDto {
  readonly today: string;
  /** Mới nhất trước; chỉ ngày có ít nhất một dòng. */
  readonly days: ReadonlyArray<{ readonly date: string; readonly lines: number; readonly minutes: number }>;
}

export const pendingDraftsQueryKey = ["worklog-assistant", "pending-drafts"] as const;

const isCount = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const isDay = (x: unknown): x is string => typeof x === "string" && isCalendarDay(x);

export function parsePendingDrafts(json: unknown): PendingDraftsDto | null {
  if (typeof json !== "object" || json === null) return null;
  const { today, days } = json as { today?: unknown; days?: unknown };
  if (!isDay(today) || !Array.isArray(days)) return null;
  const parsed: Array<PendingDraftsDto["days"][number]> = [];
  for (const d of days as unknown[]) {
    if (typeof d !== "object" || d === null) return null;
    const { date, lines, minutes } = d as { date?: unknown; lines?: unknown; minutes?: unknown };
    if (!isDay(date) || !isCount(lines) || !isCount(minutes)) return null;
    parsed.push({ date, lines, minutes });
  }
  return { today, days: parsed };
}

export const fetchPendingDrafts = (signal?: AbortSignal): Promise<FetchResult<PendingDraftsDto | null>> => getJson("/api/worklog-assistant/drafts/pending", signal, parsePendingDrafts);

/** Ngày còn nháp trước hôm nay của server, mới nhất; `null` = không có. */
export const pastPendingDate = (dto: PendingDraftsDto | undefined): string | null => dto?.days.find((d) => d.date < dto.today)?.date ?? null;

/** Số ngày hiện thành link; còn lại gộp thành "và N ngày khác". */
const MAX_DAY_LINKS = 4;

export interface PendingDraftsView {
  readonly text: string;
  readonly links: ReadonlyArray<{ readonly date: string; readonly label: string; readonly ariaLabel: string; readonly current: boolean }>;
  readonly more: string | null;
  readonly logLabel: string;
  /** Mọi ngày còn nháp, tăng dần: gửi cho hộp log. */
  readonly dates: readonly string[];
}

/** Dòng báo nháp nhiều ngày; dưới hai ngày thì không hiện (một ngày đã có nút log riêng). */
export function pendingDraftsView(dto: PendingDraftsDto | undefined, currentDate: string | null): PendingDraftsView | null {
  if (dto === undefined || dto.days.length < 2) return null;
  const t = copy.pending;
  const minutes = dto.days.reduce((sum, d) => sum + d.minutes, 0);
  const rest = dto.days.length - MAX_DAY_LINKS;
  return {
    text: t.text(dto.days.length, formatWorklogDuration(minutes * 60)),
    links: dto.days.slice(0, MAX_DAY_LINKS).map(({ date }) => ({ date, label: `${date.slice(8)}/${date.slice(5, 7)}`, ariaLabel: dayLabel(date), current: date === currentDate })),
    more: rest > 0 ? t.more(rest) : null,
    logLabel: t.log(dto.days.length),
    dates: dto.days.map((d) => d.date).reverse(),
  };
}
