/** Đã báo ai, lúc nào (234, mục UI): luật chung của trang Cần xử lý, Lỗi, Tốc độ và trang lỗi của một người. Thuần. */
import type { AffectedPersonDto, OutageDto, ToldDto } from "./errors/api.ts";
import { joinNames, recipientsOf } from "./errors/people.ts";
import { clockText } from "./errors/time-text.ts";

export const toldCopy = {
  you: "Bạn",
  youSent: "bạn",
  same: (who: string, n: number, at: string) => `${who} đã báo ${n} người lúc ${at}.`,
  sameUnknown: (n: number, at: string) => `Đã báo ${n} người lúc ${at}.`,
  several: (n: number, who: string, at: string) => `Đã báo ${n} người, lần cuối do ${who} gửi lúc ${at}.`,
  severalUnknown: (n: number, at: string) => `Đã báo ${n} người, lần cuối lúc ${at}.`,
  tellOne: (n: number, service: string) => `Nên báo ${n} người đang bị ${service} ảnh hưởng.`,
  tellMany: (services: string) => `Nên báo những người đang bị ${services} ảnh hưởng.`,
  restOne: (n: number, service: string) => `Còn ${n} người bị ${service} ảnh hưởng chưa được báo.`,
  restMany: (services: string) => `Còn người bị ${services} ảnh hưởng chưa được báo.`,
  asked: (at: string) => `Đã hỏi lúc ${at}.`,
  askedStill: (at: string) => `Đã hỏi lúc ${at}, sau đó vẫn gặp.`,
  report: (n: number) => `Báo ${n} người`,
  reportLabel: (n: number, service: string) => `Báo ${n} người bị ${service} ảnh hưởng`,
  reportRest: (n: number) => `Báo ${n} người còn lại`,
  reportRestLabel: (n: number, service: string) => `Báo ${n} người còn lại bị ${service} ảnh hưởng`,
  notTold: "(chưa báo)",
} as const;

export interface ToldState {
  /** Người cần báo: chưa được báo, không phải mình, không khoá. */
  readonly pending: ReturnType<typeof recipientsOf>;
  /** Số người đã được báo, không tính người chỉ có tin do chính mình gửi. */
  readonly told: number;
  /** Câu "đã báo"; `null` khi chưa báo ai. */
  readonly line: string | null;
}

/** Mọi lần báo của các đợt, lọc trùng theo tin, mới nhất trước. */
export function mergedTold(outages: readonly OutageDto[]): readonly ToldDto[] {
  const byId = new Map(outages.flatMap((o) => o.told ?? []).map((t) => [t.messageId, t]));
  return [...byId.values()].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}

export function toldState(people: readonly AffectedPersonDto[], told: readonly ToldDto[] | undefined, viewer: string | null, today: string): ToldState {
  const pending = recipientsOf(people.filter((p) => !p.toldAt), viewer);
  // Người gửi có `toldAt` là giờ tin của chính họ; được người khác báo sau đó thì vẫn tính.
  const times = people.flatMap((p) => (p.toldAt && !told?.some((t) => t.sentBy === p.username && t.sentAt === p.toldAt) ? [p.toldAt] : []));
  if (times.length === 0) return { pending, told: 0, line: null };
  const latest = times.reduce((a, b) => (b > a ? b : a));
  const sentBy = told?.find((t) => t.sentAt === latest)?.sentBy ?? null;
  const at = clockText(latest, today);
  const n = times.length;
  const same = times.every((t) => t === latest);
  const line =
    sentBy === null
      ? (same ? toldCopy.sameUnknown : toldCopy.severalUnknown)(n, at)
      : same
        ? toldCopy.same(sentBy === viewer ? toldCopy.you : sentBy, n, at)
        : toldCopy.several(n, sentBy === viewer ? toldCopy.youSent : sentBy, at);
  return { pending, told: n, line };
}

export interface TellHit {
  readonly service: string;
  readonly count: number;
  /** Đã báo một phần. */
  readonly partial: boolean;
}

/** Câu khuyên báo của trang Lỗi và Tốc độ; hệ đã báo hết thì nơi gọi không đưa vào. */
export function tellText(hits: readonly TellHit[]): string | null {
  const [first, ...rest] = hits;
  if (first === undefined) return null;
  if (rest.length === 0) return (first.partial ? toldCopy.restOne : toldCopy.tellOne)(first.count, first.service);
  return (hits.some((h) => h.partial) ? toldCopy.restMany : toldCopy.tellMany)(joinNames(hits.map((h) => h.service)));
}

export const reportLabel = (n: number, partial: boolean): string => (partial ? toldCopy.reportRest : toldCopy.report)(n);
export const reportAria = (n: number, service: string, partial: boolean): string => (partial ? toldCopy.reportRestLabel : toldCopy.reportLabel)(n, service);

/** Câu "đã hỏi" của một dòng lỗi lặp lại. */
export function askedText(toldAt: string | null | undefined, lastAt: string, today: string): string | null {
  if (!toldAt) return null;
  return (toldAt < lastAt ? toldCopy.askedStill : toldCopy.asked)(clockText(toldAt, today));
}
