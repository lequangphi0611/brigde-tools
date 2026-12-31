/** Trang lỗi của một người (225 AC-12): câu kết luận, lời khuyên, gom từng lần theo sự cố. */
import { toldCopy, toldState } from "../told.ts";
import { codeLabel } from "./code-labels.ts";
import type { OutageDto, PersonErrorDto, PersonErrorsDto } from "./api.ts";
import { errorsCopy } from "./errors-copy.ts";
import { joinNames, needsAdmin, placeName, type ToolName } from "./errors-logic.ts";
import { isAsked, mostFrequent, pickOutage, scatteredOutside } from "./message-body.ts";
import { clockText, vnDay } from "./time-text.ts";

const copy = errorsCopy.person;
/** Lỗi thao tác được tính cho một sự cố khi lệch không quá ngần này (spec 225, mục Luật). */
const OUTAGE_MARGIN_MS = 15 * 60_000;

export const personTitle = (data: PersonErrorsDto | null): string => (data === null ? copy.unknownTitle : copy.title(data.person.username));

const servicesOf = (errors: readonly PersonErrorDto[]): readonly string[] => [...new Set(errors.flatMap((e) => (e.outage === null ? [] : [errorsCopy.services[e.outage]])))];
/** Đúng một hệ thì nêu tên; nhiều hệ hoặc không rõ hệ nào thì không đoán. */
const oneService = (services: readonly string[]): string => (services.length === 1 ? services[0]! : copy.someService);

export function personSummary({ person, total, duringOutage, errors }: PersonErrorsDto): string {
  const { username } = person;
  if (total === 0) return copy.none(username);
  const services = servicesOf(errors);
  if (duringOutage === total) {
    const names = joinNames(services) || copy.someService;
    return total === 1 ? copy.unsureOne(username, names) : copy.unsureAll(username, total, names);
  }
  const inputs = errors.filter((e) => e.kind === "input");
  if (inputs.length === 0) return copy.notTheirs(username, total);
  // Lỗi thao tác đều trùng sự cố, phần còn lại không phải lỗi thao tác.
  if (inputs.every((e) => e.outage !== null)) return copy.unsureSome(username, duringOutage, total, oneService(services));
  return duringOutage === 0 ? copy.noneDuring(total) : copy.mixed(total - duringOutage, total);
}

/** Câu giải thích vì sao không nhắn được người này; `null` khi nhắn được. */
const blockedText = ({ person }: PersonErrorsDto, viewer: string | null): string | null => (person.username === viewer ? copy.self : person.locked ? copy.locked : null);

export const canMessage = (data: PersonErrorsDto, viewer: string | null): boolean => data.total > 0 && blockedText(data, viewer) === null;

/** Mã lỗi hỏi một lần lúc này thì không nêu thêm (GATE 2 của 234). */
const ASK_FROM = 3;

/** Mỗi mã đã hỏi hôm nay một câu, lấy tin mới nhất (server xếp mới trước). */
function askedLines({ person, errors, today, told = [] }: PersonErrorsDto, viewer: string | null): readonly string[] {
  const latest = told.filter((t, i) => told.findIndex((o) => o.tool === t.tool && o.code === t.code) === i);
  return latest.map(({ tool, code, sentAt, sentBy }) => {
    const rows = errors.filter((e) => e.tool === tool && e.code === code);
    // Chữ của dòng đang hiện; cùng mã mà hai loại, hay không còn dòng nào, thì không khẳng định.
    const kind = rows.every((e) => e.kind === rows[0]?.kind) ? (rows[0]?.kind ?? null) : null;
    const label = codeLabel(code, kind, tool) ?? code;
    const at = clockText(sentAt, today);
    const line = sentBy === null ? copy.asked(person.username, at, label) : copy.askedBy(sentBy === viewer ? toldCopy.you : sentBy, person.username, at, label);
    const last = rows.map((e) => e.lastAt).reduce((a, b) => (b > a ? b : a), "");
    return last > sentAt ? `${line}${copy.stillAfter(clockText(last, today))}` : line;
  });
}

/** Người này đã được báo về đợt đó chưa, và có phải chính người đã gửi tin không. */
function toldOfOutage(outage: OutageDto, { person }: PersonErrorsDto): { readonly at: string | null; readonly sender: boolean } {
  const sender = (outage.told ?? []).some((t) => t.sentBy === person.username);
  return { at: outage.people.find((p) => p.userId === person.userId)?.toldAt ?? null, sender };
}

/** Dòng phụ của dải sự cố trong bảng. */
export function bandText(outage: OutageDto, data: PersonErrorsDto): string {
  const people = copy.bandPeople(outage.people.length);
  const { at, sender } = toldOfOutage(outage, data);
  return at === null || sender ? people : copy.bandTold(people, data.person.username, clockText(at, data.today));
}

export function personAdvice(data: PersonErrorsDto, viewer: string | null, toolName: ToolName): readonly string[] {
  const { person, total, duringOutage, errors, outages, today } = data;
  const name = person.username;
  if (total === 0) return [copy.nothingHere(name)];
  const blocked = blockedText(data, viewer);
  const lines: string[] = [...askedLines(data, viewer)];
  const own = errors.filter((e) => e.kind === "input" && e.outage === null);
  const outage = pickOutage(outages);
  const scattered = scatteredOutside(data);
  const fromApp = errors.some((e) => e.kind === "system" || e.kind === "web");
  if (own.length > 0) {
    if (blocked === null) {
      const before = lines.length;
      if (!own.some((e) => isAsked(data, e))) lines.push(copy.askAbout(name, placeName(mostFrequent(own, (e) => e.tool).row.tool, toolName)));
      else {
        const unasked = own.filter((e) => !isAsked(data, e));
        if (unasked.length > 0) {
          const { row, count } = mostFrequent(unasked, (e) => `${e.tool} ${e.code}`);
          if (count >= ASK_FROM) lines.push(copy.askMore(codeLabel(row.code, row.kind, row.tool) ?? row.code));
        }
      }
      // Đọc mỗi câu trên thì tưởng người này không dính tới sự cố.
      const rest = own.reduce((n, e) => n + e.count, 0) + duringOutage === total;
      if (duringOutage > 0 && lines.length > before) lines.push(copy.restDuring(duringOutage, rest, oneService(servicesOf(errors))));
    }
  } else if (duringOutage > 0 && outage !== undefined) {
    const service = errorsCopy.services[outage.service];
    // Sự cố bắt đầu từ hôm qua thì câu "trước đó hôm nay không gặp gì" vô nghĩa.
    if (duringOutage === total && outages.length === 1 && vnDay(outage.from) === today && errors[0]!.firstAt >= outage.from) {
      lines.push(copy.quietBefore(clockText(outage.from, today), name));
    }
    const admin = needsAdmin(outage);
    const { at, sender } = toldOfOutage(outage, data);
    // Người gửi tin về đợt này thì không có gì để nhắn lại cho họ.
    if (blocked === null && !sender) {
      if (at !== null) lines.push(copy.toldAbout(name, service));
      else if (toldState(outage.people, outage.told, viewer, today).told > 0) lines.push(copy.notToldYet(name, outage.people.length, service));
      else if (outage.ongoing) {
        if (outage.people.length > 1) lines.push(copy.inGroup(name, outage.people.length, service));
      } else if (!admin) lines.push(copy.retry(name));
    }
    if (admin) lines.push(copy.needsAdmin);
    lines.push(copy.ownLater(service, name));
  } else if (scattered !== null) {
    if (scattered.useless) lines.push(copy.outsideBlocked(name));
    else if (blocked === null) lines.push(isAsked(data, scattered.row) ? copy.outsideAsked : copy.outsideRetry(name));
    if (fromApp) lines.push(copy.appOnly);
  } else if (fromApp) {
    lines.push(copy.appOnly);
  }
  return blocked === null ? lines : [...lines, blocked];
}

export interface PersonGroup {
  readonly outage: OutageDto | null;
  readonly rows: readonly PersonErrorDto[];
}

function outageOfRow(row: PersonErrorDto, outages: readonly OutageDto[]): OutageDto | null {
  if (row.outage === null) return null;
  const [first, last] = [Date.parse(row.firstAt), Date.parse(row.lastAt)];
  const matches = outages.filter((o) => o.service === row.outage && first >= Date.parse(o.from) - OUTAGE_MARGIN_MS && last <= Date.parse(o.to) + OUTAGE_MARGIN_MS);
  return matches.reduce<OutageDto | null>((found, o) => (found === null || o.failures > found.failures ? o : found), null);
}

/** Dòng liền nhau cùng một sự cố (hoặc cùng không trùng) nằm một nhóm. Server đã xếp cũ trước. */
export function personGroups({ errors, outages }: PersonErrorsDto): readonly PersonGroup[] {
  const groups: { outage: OutageDto | null; rows: PersonErrorDto[] }[] = [];
  for (const row of errors) {
    const outage = outageOfRow(row, outages);
    const last = groups.at(-1);
    if (last !== undefined && last.outage === outage) last.rows.push(row);
    else groups.push({ outage, rows: [row] });
  }
  return groups;
}
