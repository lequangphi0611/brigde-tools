import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { ExternalService } from "../../../shared/ports/external-calls.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { addVnDays, vnDateOf, vnDayBounds, vnTimeOf, type VnDate } from "../../../shared/vn-date.ts";
import { MAX_ERROR_EVENTS_PER_DAY, type AppErrorKind, type ErrorEvent } from "../domain/app-error.ts";
import { failedServiceOf, outageDuring, outageGapsMs, outagesOf, type Outage } from "../domain/outage.ts";
import { isAboutError, isAboutOutage, isAboutOutageOrLater, toldAtOf, type ToldMessage } from "../domain/told.ts";
import type { Account, AccountDirectory } from "./account-directory.port.ts";
import type { ErrorLogRepository } from "./error-log-repository.port.ts";
import type { ToldLog } from "./told-log.port.ts";

/** Số ngày của cột tuần và biểu đồ theo giờ, tính cả hôm nay. */
export const ERROR_WEEK_DAYS = 7;
/** Một người gặp cùng một mã ở cùng một tool từ ngần này lần trong ngày thì nổi lên (epic app-operations mục 4). */
export const REPEATED_ERROR_MIN = 3;
/** Số nhóm mã lỗi trả về của mỗi nguồn, và số giờ trả về của mỗi nhóm. */
export const MAX_ERROR_GROUPS = 20;
export const MAX_GROUP_TIMES = 10;

/** Nguồn của một lỗi; mỗi lỗi thuộc đúng một nguồn. */
export type ErrorSource = ExternalService | "input" | "app";

export interface AffectedPerson {
  readonly userId: number;
  readonly username: string;
  readonly locked: boolean;
}

/** Người bị ảnh hưởng, và lần gần nhất họ được báo (234); `null` = chưa. */
export interface ToldPerson extends AffectedPerson {
  readonly toldAt: string | null;
}

/** Một lần báo (234): tin nào, lúc nào, ai gửi (`null` khi tài khoản không còn), cho bao nhiêu người, kể cả người không bị ảnh hưởng. */
export interface Told {
  readonly messageId: number;
  readonly sentAt: string;
  readonly sentBy: string | null;
  readonly recipients: number;
}

export interface OutageView extends Pick<Outage, "service" | "from" | "to" | "ongoing" | "failures" | "unattributed" | "codes"> {
  /** Cả người có lỗi thao tác trùng sự cố. */
  readonly people: readonly ToldPerson[];
  /** Số người tự mình gặp lần hỏng của hệ ngoài: trùng giờ thôi thì chưa phải bằng chứng là hệ ngoài hỏng. */
  readonly directPeople: number;
  /** Các tin nói tới sự cố này, mới nhất trước. */
  readonly told: readonly Told[];
}

export interface RepeatedError {
  readonly person: AffectedPerson;
  readonly tool: string;
  readonly kind: AppErrorKind;
  readonly code: string;
  readonly count: number;
  readonly firstAt: string;
  readonly lastAt: string;
  /** Bao nhiêu trong `count` lần trùng sự cố. */
  readonly duringOutage: number;
  /** Hệ có thể là nguyên nhân: bỏ các lần trùng sự cố ra thì không còn đủ `REPEATED_ERROR_MIN` lần. */
  readonly outage: ExternalService | null;
  /** Số người khác gặp cùng tool và mã hôm nay. */
  readonly othersToday: number;
  /** Lần gần nhất hôm nay người này được hỏi về đúng tool và mã này (234); `null` = chưa. */
  readonly toldAt: string | null;
}

export interface ErrorGroup {
  readonly tool: string;
  readonly kind: AppErrorKind;
  readonly code: string;
  /** Chỗ xảy ra: route, việc nền, hoặc vị trí trong file JS. */
  readonly source: string;
  readonly count: number;
  /** Theo tên. Lần không của ai thì không có ở đây. */
  readonly people: readonly AffectedPerson[];
  /** Lúc bắt đầu của các dòng gần nhất, cũ trước. */
  readonly times: readonly string[];
  readonly lastAt: string;
}

export interface SourceErrors {
  readonly source: ErrorSource;
  readonly today: number;
  readonly week: number;
  /** `toldAt` chỉ có ở nguồn là hệ ngoài: đã được báo về đợt gần nhất họ gặp, hoặc về một đợt sau đó. */
  readonly people: readonly ToldPerson[];
  /** Số lần hôm nay không của ai. */
  readonly unattributed: number;
  readonly errors: readonly ErrorGroup[];
  readonly moreErrors: number;
}

export interface ErrorOverview {
  readonly today: VnDate;
  readonly total: number;
  readonly weekTotal: number;
  readonly repeated: readonly RepeatedError[];
  readonly sources: readonly SourceErrors[];
  readonly outages: readonly OutageView[];
  /** `ERROR_WEEK_DAYS` phần tử, hôm nay ở cuối; `counts` là 24 giờ VN. */
  readonly hours: readonly { readonly day: VnDate; readonly counts: readonly number[] }[];
  /** Có người chạm trần dòng chi tiết trong một ngày: số thật cao hơn. */
  readonly incomplete: boolean;
}

export interface PersonErrors {
  readonly today: VnDate;
  readonly person: AffectedPerson;
  readonly total: number;
  readonly duringOutage: number;
  readonly errors: readonly (Pick<ErrorEvent, "tool" | "kind" | "code" | "source" | "firstAt" | "lastAt" | "count"> & { readonly outage: ExternalService | null })[];
  readonly outages: readonly OutageView[];
  /** Tin hôm nay hỏi người này về một lỗi (234), mới nhất trước. Tin về sự cố nằm ở `outages`. */
  readonly told: readonly (Told & { readonly tool: string; readonly code: string })[];
}

export interface ErrorInsightDeps {
  readonly errors: Pick<ErrorLogRepository, "eventsSince">;
  readonly accounts: AccountDirectory;
  readonly told: ToldLog;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** Chu kỳ quét GitHub (phút): lỗi quét thưa như vậy vẫn là một sự cố. */
  readonly pollIntervalMin: number;
}

/** Một dòng lỗi và sự cố nó nằm trong. */
interface PlacedError {
  readonly event: ErrorEvent;
  readonly outage: Outage | null;
}

const sum = (rows: readonly PlacedError[]): number => rows.reduce((n, r) => n + r.event.count, 0);
const usersOf = (rows: readonly PlacedError[]): Set<number> => new Set(rows.flatMap((r) => (r.event.userId === null ? [] : [r.event.userId])));
const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function groupBy<K, T>(rows: Iterable<T>, keyOf: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/** Lỗi thao tác trùng sự cố thì tính cho hệ ngoài, không kết luận người dùng sai (epic app-operations mục 9). */
function sourceOf({ event, outage }: PlacedError): ErrorSource {
  if (event.kind === "external") return failedServiceOf(event) ?? "app";
  if (event.kind === "input") return outage?.service ?? "input";
  return "app";
}

/**
 * Đọc các dòng lỗi của 7 ngày, đặt từng dòng cạnh sự cố cùng lúc, và mỗi sự cố cạnh các tin đã báo về nó. Mọi trang dùng chung để không nói khác nhau.
 */
function readWeek({ errors, accounts, told, unitOfWork, clock, pollIntervalMin }: ErrorInsightDeps) {
  const now = clock.now();
  const today = vnDateOf(now);
  const firstDay = addVnDays(today, 1 - ERROR_WEEK_DAYS);
  const read = unitOfWork.run(() => ({ events: errors.eventsSince(firstDay), accounts: accounts.list(), messages: told.since(vnDayBounds(firstDay).start.toISOString()) }));
  const outages = outagesOf(read.events, outageGapsMs(pollIntervalMin), now);
  const placed = read.events.map((event): PlacedError => ({ event, outage: outageDuring(event, outages) }));
  const byId = new Map(read.accounts.map((a) => [a.userId, a]));

  const personOf = (a: Account): AffectedPerson => ({ userId: a.userId, username: a.username, locked: a.locked });
  /** Người có tài khoản, theo tên. App không xoá tài khoản nên không ai bị bỏ sót. */
  const people = (ids: Iterable<number>): AffectedPerson[] =>
    [...ids]
      .flatMap((id) => byId.get(id) ?? [])
      .map(personOf)
      .sort((a, b) => text(a.username.toLowerCase(), b.username.toLowerCase()));
  const affected = groupBy(placed.filter((p) => p.outage !== null), (p) => p.outage!);
  const toldOf = (m: ToldMessage): Told => ({ messageId: m.id, sentAt: m.sentAt, sentBy: byId.get(m.sentBy)?.username ?? null, recipients: m.recipientIds.length });
  const viewOf = (o: Outage): OutageView => {
    const messages = read.messages.filter((m) => isAboutOutage(m, o));
    return {
      service: o.service, from: o.from, to: o.to, ongoing: o.ongoing, failures: o.failures, unattributed: o.unattributed, codes: o.codes,
      people: people(new Set([...o.userIds, ...usersOf(affected.get(o) ?? [])])).map((p) => ({ ...p, toldAt: toldAtOf(p.userId, messages) })),
      directPeople: o.userIds.size, told: messages.map(toldOf),
    };
  };
  const startOfToday = vnDayBounds(today).start;
  /** Tin hôm nay hỏi về một lỗi; lỗi lặp lại cũng tính theo ngày. */
  const askedToday = read.messages.filter((m) => m.about.kind === "error" && m.sentAt >= startOfToday.toISOString());
  return { today, startOfToday, outages, placed, byId, personOf, people, messages: read.messages, askedToday, toldOf, viewOf };
}

/** Lỗi hôm nay và 7 ngày: từ đâu, ai đang gặp đi gặp lại, sự cố nào, lúc nào (225, spec mục Luật). 227 đọc cùng chỗ này. */
export class GetErrorOverview {
  constructor(private readonly deps: ErrorInsightDeps) {}

  execute(): ErrorOverview {
    const { today, startOfToday, outages, placed, byId, personOf, people, messages, askedToday, viewOf } = readWeek(this.deps);
    const todays = placed.filter((p) => p.event.day === today);
    // Sự cố hỏng lần cuối trước nửa đêm vẫn là của hôm nay khi chưa chắc đã hết, hoặc khi có lỗi hôm nay được tính cho nó.
    const blamedToday = new Set(todays.map((p) => p.outage));
    const shown = outages.filter((o) => o.toMs >= startOfToday.getTime() || o.ongoing || blamedToday.has(o));

    const sources = [...groupBy(placed, sourceOf)]
      .map(([source, week]): SourceErrors => {
        const rows = week.filter((p) => p.event.day === today);
        const groups = groupsOf(rows, people);
        return {
          source, today: sum(rows), week: sum(week), people: toldBySource(source, rows, people(usersOf(rows)), shown, messages), unattributed: sum(rows.filter((p) => p.event.userId === null)),
          errors: groups.slice(0, MAX_ERROR_GROUPS), moreErrors: Math.max(0, groups.length - MAX_ERROR_GROUPS),
        };
      })
      .sort((a, b) => b.today - a.today || b.week - a.week || text(a.source, b.source));

    return {
      today,
      total: sum(todays),
      weekTotal: sum(placed),
      repeated: repeatedOf(todays, askedToday, (id) => {
        const account = byId.get(id);
        return account && !account.locked ? personOf(account) : null;
      }),
      sources,
      outages: shown.map(viewOf),
      hours: hoursOf(placed, today),
      incomplete: [...groupBy(placed, (p) => `${p.event.day} ${p.event.userId}`).values()].some((rows) => rows.length >= MAX_ERROR_EVENTS_PER_DAY),
    };
  }
}

/** Sự cố hệ ngoài đang diễn ra (226), bắt đầu muộn nhất trước. Mỗi hệ có nhiều nhất một. Đọc cả tuần như trang Lỗi, để hai trang nói cùng một giờ bắt đầu và cùng những người. */
export class GetOngoingOutages {
  constructor(private readonly deps: ErrorInsightDeps) {}

  execute(): OutageView[] {
    const { outages, viewOf } = readWeek(this.deps);
    return outages.filter((o) => o.ongoing).map(viewOf);
  }
}

/** Lỗi hôm nay của một người, đặt cạnh sự cố cùng lúc (225). `null` khi không có tài khoản đó. */
export class GetPersonErrors {
  constructor(private readonly deps: ErrorInsightDeps) {}

  execute(userId: number): PersonErrors | null {
    const { today, outages, placed, byId, personOf, askedToday, toldOf, viewOf } = readWeek(this.deps);
    const account = byId.get(userId);
    if (!account) return null;
    const mine = placed.filter((p) => p.event.userId === userId && p.event.day === today).sort((a, b) => text(a.event.firstAt, b.event.firstAt));
    const during = mine.filter((p) => p.outage !== null);
    return {
      today,
      person: personOf(account),
      total: sum(mine),
      duringOutage: sum(during),
      errors: mine.map(({ event: { tool, kind, code, source, firstAt, lastAt, count }, outage }) => ({ tool, kind, code, source, firstAt, lastAt, count, outage: outage?.service ?? null })),
      outages: outages.filter((o) => during.some((p) => p.outage === o)).map(viewOf),
      told: askedToday.flatMap((m) => (m.about.kind === "error" && m.recipientIds.includes(userId) ? [{ ...toldOf(m), tool: m.about.tool, code: m.about.code }] : [])),
    };
  }
}

/**
 * Người gặp lỗi hôm nay ở một nguồn, kèm đã được báo chưa. Một dòng gộp mọi đợt hỏng của hệ đó nên xét theo đợt gần nhất từng người gặp; tin về đợt sau
 * cũng tính, vì nút báo ở dòng này luôn soạn tin về đợt mới nhất cho mọi người. Người chỉ gặp lỗi lẻ thì xét theo đợt gần nhất của hệ.
 */
function toldBySource(source: ErrorSource, rows: readonly PlacedError[], people: readonly AffectedPerson[], shown: readonly Outage[], messages: readonly ToldMessage[]): ToldPerson[] {
  const latest = shown.find((o) => o.service === source); // `outagesOf`: bắt đầu muộn nhất trước
  return people.map((p) => {
    const met = new Set(rows.filter((r) => r.event.userId === p.userId).map((r) => r.outage));
    const outage = shown.find((o) => met.has(o)) ?? latest;
    return { ...p, toldAt: outage === undefined ? null : toldAtOf(p.userId, messages.filter((m) => isAboutOutageOrLater(m, outage))) };
  });
}

function groupsOf(rows: readonly PlacedError[], peopleOf: (ids: Iterable<number>) => AffectedPerson[]): ErrorGroup[] {
  return [...groupBy(rows, ({ event: e }) => JSON.stringify([e.tool, e.kind, e.code, e.source])).values()]
    .map((group): ErrorGroup => {
      const { tool, kind, code, source } = group[0]!.event;
      return { tool, kind, code, source, count: sum(group), people: peopleOf(usersOf(group)), times: group.map((p) => p.event.firstAt).sort(text).slice(-MAX_GROUP_TIMES), lastAt: group.map((p) => p.event.lastAt).sort(text).at(-1)! };
    })
    .sort((a, b) => b.count - a.count || text(a.code, b.code) || text(a.source, b.source));
}

function repeatedOf(todays: readonly PlacedError[], askedToday: readonly ToldMessage[], personOf: (userId: number) => AffectedPerson | null): RepeatedError[] {
  const candidates = todays.filter((p) => p.event.kind !== "external" && p.event.userId !== null);
  const usersByCode = new Map([...groupBy(candidates, codeKey)].map(([key, rows]) => [key, usersOf(rows).size]));
  return [...groupBy(candidates, (p) => `${p.event.userId} ${codeKey(p)}`).values()]
    .flatMap((rows): RepeatedError[] => {
      const count = sum(rows);
      const person = count >= REPEATED_ERROR_MIN ? personOf(rows[0]!.event.userId!) : null;
      if (person === null) return [];
      const { tool, kind, code } = rows[0]!.event;
      const byService = [...groupBy(rows.filter((p) => p.outage !== null), (p) => p.outage!.service)].map(([service, during]) => ({ service, count: sum(during) })).sort((a, b) => b.count - a.count);
      const duringOutage = byService.reduce((n, s) => n + s.count, 0);
      return [{
        person, tool, kind, code, count,
        firstAt: rows.map((p) => p.event.firstAt).sort(text)[0]!,
        lastAt: rows.map((p) => p.event.lastAt).sort(text).at(-1)!,
        duringOutage,
        outage: count - duringOutage < REPEATED_ERROR_MIN ? (byService[0]?.service ?? null) : null,
        othersToday: usersByCode.get(codeKey(rows[0]!))! - 1,
        toldAt: askedToday.find((m) => isAboutError(m, tool, code) && m.recipientIds.includes(person.userId))?.sentAt ?? null,
      }];
    })
    .sort((a, b) => Number(a.outage !== null) - Number(b.outage !== null) || b.count - a.count || text(a.person.username, b.person.username) || text(a.code, b.code));
}

const codeKey = ({ event: e }: PlacedError): string => JSON.stringify([e.tool, e.kind, e.code]);

/** Số lỗi theo giờ VN; cả dòng lặp tính vào giờ của lần đầu, vì sổ lỗi không giữ giờ từng lần lặp. */
function hoursOf(placed: readonly PlacedError[], today: VnDate): ErrorOverview["hours"] {
  const days = Array.from({ length: ERROR_WEEK_DAYS }, (_, i) => ({ day: addVnDays(today, i + 1 - ERROR_WEEK_DAYS), counts: new Array<number>(24).fill(0) }));
  const counts = new Map(days.map((d) => [d.day, d.counts]));
  for (const { event } of placed) {
    const row = counts.get(event.day);
    if (row) row[Number(vnTimeOf(new Date(event.firstAt)).slice(0, 2))]! += event.count;
  }
  return days;
}
