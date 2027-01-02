/** Luật chọn câu của trang Cần xử lý (227, mục UI). Thuần: mức và thứ tự là của server, ở đây chỉ ghép câu và chọn đích. */
import type { AffectedPersonDto, Service } from "../errors/api.ts";
import { codeLabel } from "../errors/code-labels.ts";
import { errorsCopy } from "../errors/errors-copy.ts";
import { GITHUB_SETUP, joinNames, KEY_PROBLEMS, placeName, recipientsOf, type ToolName } from "../errors/errors-logic.ts";
import { clockText, timeOf } from "../errors/time-text.ts";
import { GIGABYTE, numberText, percentText, queueWaitText } from "../speed/format.ts";
import { speedCopy } from "../speed/speed-copy.ts";
import { toldState } from "../told.ts";
import type {
  AppErrorItemDto,
  AppErrorRowDto,
  AppSlowItemDto,
  AttentionDto,
  AttentionItemDto,
  AttentionLevel,
  BackupItemDto,
  DiskItemDto,
  IdleBoardItemDto,
  IdleItemDto,
  NotStartedItemDto,
  QueueItemDto,
  ServiceItemDto,
  StuckItemDto,
} from "./api.ts";
import { attentionCopy as copy } from "./attention-copy.ts";

export type RowLink =
  | { readonly label: string; readonly ariaLabel?: string; readonly to: "/admin/errors" | "/admin/speed" | "/admin/usage" | "/admin/ai-settings" | "/admin/data" | "/queue" | "/status" }
  | { readonly label: string; readonly to: "/admin/errors/$userId"; readonly userId: number };

export interface Report {
  readonly service: Service;
  readonly name: string;
  readonly people: ReturnType<typeof recipientsOf>;
  /** Đã báo một phần: nút nói "còn lại". */
  readonly partial: boolean;
}

interface Content {
  readonly title: string;
  readonly todo: string;
  /** Rỗng thì không vẽ. */
  readonly why: string;
  readonly report: Report | null;
  /** Dòng "đã báo" của dòng hệ ngoài (234). */
  readonly told?: string | null;
  readonly links: readonly RowLink[];
}

export interface Row extends Content {
  readonly id: string;
  readonly kind: AttentionItemDto["kind"];
  readonly level: AttentionLevel;
}

export interface RowContext {
  readonly today: string;
  readonly viewer: string | null;
  readonly toolName: ToolName;
  /** Trang cũng có dòng AI: hàng đợi kẹt có thể do nó. */
  readonly aiInList: boolean;
}

export interface Group {
  readonly level: AttentionLevel;
  readonly name: string;
  readonly rows: readonly Row[];
}

const LEVELS: readonly AttentionLevel[] = ["now", "look", "info"];
/** Tiêu đề nêu tên tới ngần này người; đông hơn thì đếm. */
const TITLE_NAMES = 3;
/** Phần "vì sao" nêu tên tới ngần này. */
const WHY_NAMES = 5;
const WHY_ERRORS = 3;
const NOT_CONFIGURED = "translate_failed:not_configured";
const NOTICE_CODES: ReadonlySet<string> = new Set(["notice_failed", "toast_failed"]);

const LINKS = {
  errors: { label: copy.links.errors, to: "/admin/errors" },
  cause: { label: copy.links.cause, to: "/admin/errors" },
  speed: { label: copy.links.speed, to: "/admin/speed" },
  usage: { label: copy.links.usage, to: "/admin/usage" },
  queue: { label: copy.links.queue, to: "/queue" },
  status: { label: copy.links.status, to: "/status" },
  ai: { label: copy.links.ai, to: "/admin/ai-settings" },
  data: { label: copy.links.data, to: "/admin/data" },
} as const satisfies Record<string, RowLink>;

const sentences = (...parts: readonly (string | null)[]): string => parts.filter((p) => p !== null).join(" ");
const nameOf = (p: AffectedPersonDto, viewer: string | null): string => (p.username === viewer ? `${p.username}${copy.self}` : p.username);
/** "a, b, c, d, e và 2 người khác". */
const someNames = (names: readonly string[]): string => (names.length > WHY_NAMES ? copy.moreNames(names.slice(0, WHY_NAMES).join(", "), names.length - WHY_NAMES) : joinNames(names));
const titleNames = (names: readonly string[]): string => (names.length > TITLE_NAMES ? copy.people(names.length) : joinNames(names));
const gbText = (bytes: number): string => `${numberText(bytes / GIGABYTE)} GB`;

const topCode = (item: ServiceItemDto): string => item.outage?.codes[0]?.code ?? "";
/** Số lần bị bảo gọi chậm lại nhiều hơn số lần hỏng. */
const mostlyLimited = (item: ServiceItemDto): boolean => item.now.limited > item.now.failed;

function serviceWhy(item: ServiceItemDto, ctx: RowContext, noOneElse: boolean): string {
  const { outage, over, failedPercent } = item;
  const { calls, failed, limited, percent } = item.now;
  const text = copy.service;
  const from = clockText(item.now.from, ctx.today);
  const rate = percentText(percent ?? 0, over, failedPercent);
  const parts: (string | null)[] = [];
  if (calls === 0) parts.push(text.noCalls(from));
  else if (mostlyLimited(item)) parts.push(text.limitedCalls(numberText(limited), numberText(calls), from), failed > 0 ? text.otherFailed(numberText(failed)) : null);
  else if (failed > 0) {
    // Chưa thành sự cố thì tiêu đề đã nói số lần.
    parts.push(outage === null ? text.plainRate(rate, failedPercent) : text.failedCalls(numberText(failed), numberText(calls), from, over ? text.rate(rate, failedPercent) : null));
    parts.push(limited > 0 ? text.otherLimited(numberText(limited)) : null);
  } else parts.push(text.allOk(from, numberText(calls)));

  if (outage !== null) {
    if (outage.people.length === 0) parts.push(speedCopy.service.backgroundOnly);
    else {
      const self = outage.people.some((p) => p.username === ctx.viewer);
      const locked = outage.people.filter((p) => p.locked && p.username !== ctx.viewer).length;
      parts.push(speedCopy.service.people(outage.people.length, self, locked), noOneElse ? speedCopy.service.noOneElse : null);
    }
  }
  return sentences(...parts);
}

function serviceRow(item: ServiceItemDto, ctx: RowContext): Content {
  const { service, outage } = item;
  const name = errorsCopy.services[service] ?? service;
  const text = copy.service;
  if (outage === null) {
    const title = text.plainTitle(name, numberText(item.now.failed), numberText(item.now.calls), clockText(item.now.from, ctx.today));
    return { title, todo: text.plainTodo, why: serviceWhy(item, ctx, false), report: null, links: [LINKS.speed] };
  }
  const code = topCode(item);
  const limited = mostlyLimited(item);
  const titleOf = limited || (item.now.failed === 0 && code.endsWith("rate_limited")) ? text.limitedTitle : text.failedTitle;
  const state = toldState(outage.people, outage.told, ctx.viewer, ctx.today);
  const people = state.pending;
  const partial = state.told > 0 && people.length > 0;

  const [cause, link]: readonly [string | null, RowLink] = KEY_PROBLEMS.has(code)
    ? [text.key, LINKS.ai]
    : service === "ai" && (limited || code === "ai_failed:rate_limited")
      ? [text.aiLimited, LINKS.ai]
      : GITHUB_SETUP.has(code)
        ? [githubCause(code), LINKS.status]
        : [limited ? text.limited(name) : null, LINKS.cause];
  // Nguyên nhân đã có chỗ sửa riêng thì không bảo xem hay thử gì thêm.
  const next = link !== LINKS.cause ? null : people.length > 0 ? text.onePerson : service === "ai" ? text.seeErrors : text.tryIt(name);
  return {
    title: titleOf(name, clockText(outage.from, ctx.today), clockText(outage.to, ctx.today)),
    // Việc app tự chạy cũng hỏng thì không riêng ai, dù mới một người gặp.
    todo: sentences(cause, partial ? text.tellRest(people.length) : people.length > 0 && (outage.directPeople >= 2 || outage.unattributed > 0) ? text.tell(people.length) : next),
    why: serviceWhy(item, ctx, people.length === 0 && state.told === 0),
    report: people.length > 0 ? { service, name, people, partial } : null,
    told: state.line,
    links: [link === LINKS.cause ? { ...link, ariaLabel: copy.links.causeLabel(name) } : link],
  };
}

const githubCause = (code: string): string | null => (errorsCopy.todo.github as Readonly<Record<string, string>>)[code] ?? null;

function diskRow({ freeBytes, totalBytes, limitBytes }: DiskItemDto): Content {
  // Làm tròn xuống: còn 4,96 GB mà ghi "5 GB" thì trái với ngưỡng.
  const free = `${numberText(Math.floor((freeBytes / GIGABYTE) * 10) / 10)} GB`;
  const limit = gbText(limitBytes);
  const total = totalBytes === null ? null : `${numberText(Math.round(totalBytes / GIGABYTE))} GB`;
  return { title: copy.disk.title(free), todo: copy.disk.todo(limit), why: copy.disk.why(total, limit), report: null, links: [LINKS.status] };
}

function backupRow({ reason, level, lastGoodAt }: BackupItemDto, ctx: RowContext): Content {
  const text = copy.backup;
  const now = level === "now";
  const known = reason === "corrupt" || reason === "low_disk" || reason === "busy" ? text[reason] : null;
  const why =
    lastGoodAt === null
      ? sentences(text.none, reason === "corrupt" ? text.deployCopy : null)
      : text.last(clockText(lastGoodAt, ctx.today), now && reason !== "corrupt");
  return { title: known?.title ?? text.otherTitle, todo: known?.todo ?? (now ? text.otherNow : text.otherLook), why, report: null, links: [LINKS.status] };
}

function stuckRow({ tool, code, people, others }: StuckItemDto, ctx: RowContext): Content {
  const text = copy.stuck;
  const label = `“${codeLabel(code, "input", tool) ?? code}”`;
  const place = placeName(tool, ctx.toolName);
  const names = people.map((p) => nameOf(p.person, ctx.viewer));
  const one = people.length === 1 ? people[0]! : null;
  const alone = one !== null && others.length === 0 ? one : null;
  /** Đã hỏi người đó: chỉ nói về người nhắn được (dòng về mình hay tài khoản khoá giữ câu cũ). */
  const askedAt = (p: StuckItemDto["people"][number]): string | null => (p.toldAt && p.person.username !== ctx.viewer && !p.person.locked ? p.toldAt : null);
  const aloneAsked = alone === null ? null : askedAt(alone);
  const todo =
    alone !== null && aloneAsked !== null
      ? (aloneAsked < alone.lastAt ? text.askedStill : text.asked)(alone.person.username, clockText(aloneAsked, ctx.today))
      : alone === null
      ? others.length > 0
        ? text.others(others.length)
        : text.shared
      : alone.person.username === ctx.viewer
        ? text.self
        : alone.person.locked
          ? text.locked
          : text.ask(alone.person.username, place);
  /** "lần cuối lúc …" của một người, kèm giờ đã hỏi; chỉ một người thì câu việc cần làm đã nói rồi. */
  const lastText = (p: StuckItemDto["people"][number]): string => {
    const asked = alone === null ? askedAt(p) : null;
    return `${clockText(p.lastAt, ctx.today)}${asked === null ? "" : text.askedSuffix(clockText(asked, ctx.today))}`;
  };
  const rows = people.slice(0, TITLE_NAMES).map((p) => text.row(nameOf(p.person, ctx.viewer), p.count, lastText(p)));
  const why = sentences(
    one !== null ? text.oneWhy(place, lastText(one)) : text.manyWhy(place, rows.join("; "), people.length - rows.length),
    others.length > 0 ? text.also(someNames(others.map((p) => nameOf(p, ctx.viewer)))) : null,
    text.end,
  );
  return {
    title: one !== null ? text.oneTitle(names[0]!, label, one.count) : text.manyTitle(titleNames(names), label),
    todo,
    why,
    report: null,
    links: [alone === null ? LINKS.errors : { label: copy.links.person(alone.person.username), to: "/admin/errors/$userId", userId: alone.person.userId }],
  };
}

function queueRow(item: QueueItemDto, ctx: RowContext): Content {
  const text = copy.queue;
  const later = item.later > 0 ? text.later(numberText(item.later)) : null;
  if (item.over) {
    const longest = item.longestWaitMs === null ? null : queueWaitText(item.longestWaitMs, true, item.waitMinutes);
    return {
      title: text.overTitle(numberText(item.waiting), longest),
      todo: ctx.aiInList ? text.aiTodo : text.overTodo,
      why: sentences(text.overWhy(item.waitMinutes), later, item.failed > 0 ? text.alsoFailed(numberText(item.failed)) : null),
      report: null,
      links: [LINKS.queue],
    };
  }
  return {
    title: text.failedTitle(numberText(item.failed)),
    todo: item.paused ? text.pausedTodo : text.failedTodo,
    why: sentences(text.failedWhy, later),
    report: null,
    links: [LINKS.queue],
  };
}

function appSlowRow({ over, percent, slowMs, slowPercent, routes }: AppSlowItemDto, ctx: RowContext): Content {
  const text = copy.appSlow;
  const tools = [...new Set(routes.map((r) => placeName(r.tool, ctx.toolName)))];
  const rest = { report: null, links: [LINKS.speed] } as const;
  if (over) {
    // "Hay chậm nhất" chỉ nêu tool của route đứng đầu (server xếp nhiều lần chậm trước; e2e 227 khoá).
    return {
      title: text.overTitle(percentText(percent ?? slowPercent, true, slowPercent), numberText(slowMs / 1_000)),
      todo: text.overTodo,
      why: sentences(text.overWhy(slowPercent), tools.length > 0 ? text.slowest(tools[0]!) : null),
      ...rest,
    };
  }
  return {
    title: routes.length === 1 ? text.oneTitle(tools[0]!) : text.manyTitle(routes.length),
    todo: text.todo,
    why: sentences(routes.length > 1 ? text.where(joinNames(tools)) : null, text.week),
    ...rest,
  };
}

const total = (rows: readonly AppErrorRowDto[]): number => rows.reduce((n, r) => n + r.count, 0);

/** Ba loại lỗi có câu riêng; nhiều loại cùng lúc thì ưu tiên lỗi thường, rồi cấu hình AI, rồi thông báo. */
function appErrorRow({ errors, people }: AppErrorItemDto, ctx: RowContext): Content {
  const text = copy.appError;
  const config = errors.filter((e) => e.code === NOT_CONFIGURED);
  const notice = errors.filter((e) => NOTICE_CODES.has(e.code.split(":", 1)[0]!));
  const plain = errors.filter((e) => !config.includes(e) && !notice.includes(e));
  const lastOf = (rows: readonly AppErrorRowDto[]): string => clockText(rows.map((r) => r.lastAt).reduce((a, b) => (b > a ? b : a)), ctx.today);
  const labelOf = (e: AppErrorRowDto): string => `“${codeLabel(e.code, e.kind, e.tool) ?? e.code}”`;
  const alsoNotice = notice.length > 0 ? text.alsoNotice : null;

  if (plain.length > 0) {
    const [only, ...more] = plain;
    const listed = plain.slice(0, WHY_ERRORS).map((e) => text.row(labelOf(e), e.count));
    return {
      title: more.length === 0 ? text.oneTitle(labelOf(only!), only!.count) : text.manyTitle(plain.length, total(plain)),
      todo: sentences(text.todo, config.length > 0 ? text.alsoConfig : null, alsoNotice),
      why: sentences(
        more.length === 0 ? text.where(placeName(only!.tool, ctx.toolName)) : text.moreRows(listed.join(", "), plain.length - listed.length),
        text.last(lastOf(plain)),
        people.length > 0 ? text.who(someNames(people.map((p) => nameOf(p, ctx.viewer)))) : text.background,
        text.midnight,
      ),
      report: null,
      // Trang Tình trạng nói cả hai nguyên nhân chưa cấu hình được.
      links: config.length > 0 ? [LINKS.errors, LINKS.status] : [LINKS.errors],
    };
  }
  if (config.length > 0) {
    return { title: text.configTitle, todo: sentences(text.configTodo, alsoNotice), why: text.configWhy(total(config), lastOf(config)), report: null, links: [LINKS.ai, LINKS.status] };
  }
  return {
    title: text.noticeTitle,
    todo: text.noticeTodo,
    why: notice.length === 0 ? "" : sentences(text.noticeWhy(total(notice), lastOf(notice)), text.midnight),
    report: null,
    links: [LINKS.errors],
  };
}

function notStartedRow({ people, startDays }: NotStartedItemDto, ctx: RowContext): Content {
  const names = people.map((p) => nameOf(p, ctx.viewer));
  const onlySelf = people.every((p) => p.username === ctx.viewer);
  return {
    title: copy.usage.notStartedTitle(titleNames(names), startDays),
    todo: onlySelf ? copy.usage.onlySelf : copy.usage.notStartedTodo,
    why: names.length > TITLE_NAMES ? copy.usage.including(someNames(names)) : "",
    report: null,
    links: [LINKS.usage],
  };
}

function idleRow({ people, idleDays }: IdleItemDto, ctx: RowContext): Content {
  const names = people.map((p) => nameOf(p.person, ctx.viewer));
  const onlySelf = people.every((p) => p.person.username === ctx.viewer);
  const listed = people.slice(0, WHY_NAMES).map((p) => copy.usage.ago(nameOf(p.person, ctx.viewer), p.lastUsedDaysAgo));
  return {
    title: copy.usage.idleTitle(titleNames(names), idleDays),
    todo: onlySelf ? copy.usage.onlySelf : copy.usage.idleTodo,
    why: copy.usage.lastUsed(listed.join("; "), people.length - listed.length),
    report: null,
    links: [LINKS.usage],
  };
}

function idleBoardRow({ boards, idleAfterDays }: IdleBoardItemDto): Content {
  const text = copy.idleBoard;
  const names = boards.map((b) => b.title || `${b.owner}/${b.number}`);
  const listed = names.slice(0, TITLE_NAMES).join(", ");
  const rows = boards.map((b, i) => (b.lastOpenedOn === null ? text.neverOpened : text.opened)(names[i]!, b.idleDays));
  const one = boards.length === 1;
  return {
    title: one ? text.oneTitle(names[0]!, idleAfterDays) : text.manyTitle(boards.length, idleAfterDays, names.length > TITLE_NAMES ? text.moreBoards(listed, names.length - TITLE_NAMES) : listed),
    todo: one ? text.oneTodo : text.manyTodo,
    why: text.why(rows.join("; ")),
    report: null,
    links: [LINKS.data],
  };
}

function contentOf(item: AttentionItemDto, ctx: RowContext): Content | null {
  switch (item.kind) {
    case "service": return serviceRow(item, ctx);
    case "disk": return diskRow(item);
    case "backup": return backupRow(item, ctx);
    case "stuck": return stuckRow(item, ctx);
    case "queue": return queueRow(item, ctx);
    case "app_slow": return appSlowRow(item, ctx);
    case "app_error": return appErrorRow(item, ctx);
    case "not_started": return notStartedRow(item, ctx);
    case "idle": return idleRow(item, ctx);
    case "idle_board": return idleBoardRow(item);
    // Server mới hơn tab đang mở (loại việc thêm sau): bỏ qua, không vỡ trang.
    default: return null;
  }
}

export function rowOf(item: AttentionItemDto, ctx: RowContext): Row | null {
  const content = contentOf(item, ctx);
  return content === null ? null : { id: item.id, kind: item.kind, level: item.level, ...content };
}

/** Ba nhóm theo mức, giữ thứ tự server trả trong mỗi nhóm; nhóm trống thì không có. */
export function groupsOf({ items }: Pick<AttentionDto, "items">, ctx: Omit<RowContext, "aiInList">): readonly Group[] {
  const full: RowContext = { ...ctx, aiInList: items.some((i) => i.kind === "service" && i.service === "ai") };
  const rows = items.map((i) => rowOf(i, full)).filter((r) => r !== null);
  return LEVELS.map((level) => ({ level, name: copy.groups[level], rows: rows.filter((r) => r.level === level) })).filter((g) => g.rows.length > 0);
}

export function headlineText({ count, severe }: Pick<AttentionDto, "count" | "severe">): string {
  const text = copy.headline;
  if (count === 0) return text.none;
  if (severe === 0) return text.look(count);
  return severe === count ? text.now(count) : text.mixed(count, severe);
}

/** Tối đa một câu khuyên. */
export function adviceText({ count, items }: Pick<AttentionDto, "count" | "items">): string | null {
  if (items.length === 0) return copy.advice.empty;
  if (count === 0) return copy.advice.infoOnly;
  // Cùng hỏng một lúc mới gợi ý mạng: hệ bảo gọi chậm lại, key bị từ chối hay GitHub CLI hỏng thì đã rõ nguyên nhân.
  const down = items.filter((i) => i.kind === "service" && i.level === "now" && !mostlyLimited(i) && !KEY_PROBLEMS.has(topCode(i)) && !GITHUB_SETUP.has(topCode(i)));
  return down.length >= 2 ? copy.advice.network : null;
}

export const noteText = ({ checkedAt, items }: Pick<AttentionDto, "checkedAt" | "items">): string => (items.length === 0 ? copy.emptyNote : copy.note)(timeOf(checkedAt));
