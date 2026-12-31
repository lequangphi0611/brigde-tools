/** Tin gợi ý (225 AC-13, mục UI "Tin gợi ý"). Luôn ghi ngày vì người nhận có thể đọc muộn. */
import type { About } from "../messages/api.ts";
import type { ErrorKind, OutageDto, PersonErrorDto, PersonErrorsDto, Service } from "./api.ts";
import { codeLabel } from "./code-labels.ts";
import { errorsCopy } from "./errors-copy.ts";
import { GITHUB_SETUP, joinNames, KEY_PROBLEMS, needsAdmin, placeName, type ToolName } from "./errors-logic.ts";
import { dayMonth, timeOf, vnDay } from "./time-text.ts";

const SERVICE_TOOL: Readonly<Record<Exclude<Service, "ai">, string>> = { github: "Issue Translator", jira: "Worklog Assistant", slack: "Slack Catchup" };
/** Lỗi hệ ngoài mà người dùng thử lại cũng không được: key chung, board hay tài khoản GitHub chung. */
const RETRY_USELESS = new Set([...KEY_PROBLEMS, ...GITHUB_SETUP, "github_failed:project_not_found"]);
const TOKEN_LABEL = codeLabel("jira_check_failed:unauthorized", "input", "worklog-assistant");

/** Sự cố nói tới khi có nhiều: đang diễn ra trước, rồi nhiều lần hỏng nhất; bằng nhau thì đợt đứng trước (gần nhất). */
export const pickOutage = (outages: readonly OutageDto[]): OutageDto | undefined =>
  outages.reduce<OutageDto | undefined>((found, o) => (found === undefined || Number(o.ongoing) - Number(found.ongoing) > 0 || (o.ongoing === found.ongoing && o.failures > found.failures) ? o : found), undefined);

/** Tin gợi ý kèm việc nó nói tới (234): hai thứ đi cùng một nhánh để không lệch nhau. */
export interface Suggested {
  readonly body: string;
  readonly about: About;
  /** Loại lỗi của dòng được nêu, khi `about` là một lỗi. */
  readonly errorKind?: ErrorKind;
}

/**
 * Tin cho một hệ ngoài. `outages` là các đợt của hệ đó, gần nhất trước (không rỗng); `aiTools` là tên tool đã gặp lỗi AI.
 * Còn đợt đang diễn ra thì nói về đợt đó. Xét mã trước: key chung hay tài khoản GitHub chung thì đã qua hay chưa cũng nói như nhau.
 */
export function outageMessage(service: Service, outages: readonly OutageDto[], today: string, aiTools: readonly string[]): Suggested {
  const name = errorsCopy.services[service];
  const tool = service === "ai" ? joinNames(aiTools) || "Bridge Tools" : SERVICE_TOOL[service];
  const picked = pickOutage(outages)!;
  const code = picked.codes[0]?.code ?? "";
  const since = `từ ${timeOf(picked.from)} ngày ${dayMonth(vnDay(picked.from))}`;
  /** Câu nói "đang …": lúc gửi vẫn coi là đang hỏng. */
  const now = (body: string): Suggested => ({ body, about: { kind: "outage", service, from: picked.from, to: null } });
  const over = (body: string, from: string, to: string): Suggested => ({ body, about: { kind: "outage", service, from, to } });
  if (GITHUB_SETUP.has(code)) return now(`Chào bạn, phần GitHub của Bridge Tools đang trục trặc ${since}. Đây không phải lỗi của bạn. Bạn không cần làm gì, mình đang xử lý.`);
  // Còn lại của `needsAdmin` là chuyện key AI chung.
  if (needsAdmin(picked)) {
    return now(`Chào bạn, phần AI của Bridge Tools đang trục trặc ${since} vì key AI chung có vấn đề. Bạn không cần làm gì, mình đang xử lý. Trong lúc chờ, bạn vẫn dùng được các phần không cần AI.`);
  }
  if (!picked.ongoing) {
    const after = `nên có thể bạn đã gặp lỗi ở ${tool}. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.`;
    const endedToday = outages.filter((o) => vnDay(o.to) === today);
    if (endedToday.length > 1) {
      // Câu "lỗi vài lần" nói về mọi đợt đó: từ đầu đợt đầu tới cuối đợt cuối.
      const from = endedToday.map((o) => o.from).reduce((a, b) => (b < a ? b : a));
      const to = endedToday.map((o) => o.to).reduce((a, b) => (b > a ? b : a));
      return over(`Chào bạn, hôm nay ${dayMonth(today)} ${name} lỗi vài lần ${after}`, from, to);
    }
    const { from, to } = endedToday[0] ?? picked;
    const [fromDay, toDay] = [dayMonth(vnDay(from)), dayMonth(vnDay(to))];
    const span = fromDay === toDay ? `từ ${timeOf(from)} tới ${timeOf(to)} ngày ${toDay}` : `từ ${timeOf(from)} ngày ${fromDay} tới ${timeOf(to)} ngày ${toDay}`;
    return over(`Chào bạn, ${span} ${name} bị lỗi ${after}`, from, to);
  }
  if (code === "ai_failed:timeout") {
    return now(`Chào bạn, AI đang trả lời chậm ${since} nên phần dịch và soạn nháp có thể báo lỗi. Đây không phải lỗi của bạn. Bạn chờ vài phút rồi thử lại nhé.`);
  }
  const advice = service === "jira" ? "Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm." : "Đây không phải lỗi của bạn.";
  return now(`Chào bạn, ${name} đang lỗi ${since} nên ${tool} có thể báo lỗi. ${advice} Lát nữa bạn thử lại nhé.`);
}

/** Khoá có tổng số lần cao nhất. */
export function mostFrequent(rows: readonly PersonErrorDto[], keyOf: (row: PersonErrorDto) => string): { readonly row: PersonErrorDto; readonly count: number } {
  const totals = new Map<string, { row: PersonErrorDto; count: number }>();
  for (const row of rows) {
    const found = totals.get(keyOf(row));
    if (found) found.count += row.count;
    else totals.set(keyOf(row), { row, count: row.count });
  }
  return [...totals.values()].reduce((a, b) => (b.count > a.count ? b : a));
}

/** Hôm nay đã có tin hỏi người này về đúng tool và mã của dòng này (234). */
export const isAsked = (data: PersonErrorsDto, row: PersonErrorDto): boolean => (data.told ?? []).some((t) => t.tool === row.tool && t.code === row.code);

/** Người chỉ có lỗi hệ ngoài lẻ tẻ (kèm lỗi app hay không): dòng hệ ngoài để nói tới, và thử lại có ích không. `null`: không phải trường hợp đó. */
export function scatteredOutside({ duringOutage, errors }: PersonErrorsDto): { readonly row: PersonErrorDto; readonly useless: boolean } | null {
  if (duringOutage > 0 || errors.some((e) => e.kind === "input")) return null;
  const external = errors.filter((e) => e.kind === "external");
  if (external.length === 0) return null;
  const blocking = external.filter((e) => RETRY_USELESS.has(e.code));
  const { row } = mostFrequent(blocking.length > 0 ? blocking : external, (e) => `${e.tool} ${e.code}`);
  return { row, useless: blocking.length > 0 };
}

/** Tin cho riêng một người: lỗi riêng, rồi sự cố, rồi lỗi hệ ngoài lẻ tẻ, rồi lỗi của app. */
export function personMessage(data: PersonErrorsDto, toolName: ToolName): Suggested | null {
  const { username } = data.person;
  const day = dayMonth(data.today);
  const place = (tool: string): string => placeName(tool, toolName);
  const own = data.errors.filter((e) => e.kind === "input" && e.outage === null);
  const about = ({ tool, code, kind }: PersonErrorDto) => ({ about: { kind: "error", tool, code } satisfies About, errorKind: kind });
  if (own.length > 0) {
    // Hỏi xong một mã thì nháp chuyển sang mã chưa hỏi (234).
    const unasked = own.filter((e) => !isAsked(data, e));
    const { row, count } = mostFrequent(unasked.length > 0 ? unasked : own, (e) => `${e.tool} ${e.code}`);
    const label = codeLabel(row.code, row.kind, row.tool);
    const token = label === TOKEN_LABEL || row.code === "needs_reentry" ? "Nếu Jira không nhận token, bạn tạo token mới rồi dán lại ở trang Kết nối Jira. " : "";
    return { body: `Chào ${username}, mình thấy ngày ${day} bạn gặp lỗi ${label === null ? "" : `"${label}" `}${count} lần ở ${place(row.tool)}. Bạn có đang vướng không? ${token}Nhắn mình qua chat nếu cần giúp nhé.`, ...about(row) };
  }
  const during = data.errors.filter((e) => e.outage !== null);
  const outage = during.length > 0 ? pickOutage(data.outages) : undefined;
  if (outage !== undefined) {
    const { service } = outage;
    const tools = [...new Set(during.filter((e) => e.outage === service).map((e) => place(e.tool)))];
    return outageMessage(service, data.outages.filter((o) => o.service === service), data.today, tools);
  }
  const scattered = scatteredOutside(data);
  if (scattered !== null) {
    const { row, useless } = scattered;
    const label = codeLabel(row.code, row.kind, row.tool);
    const next = useless ? "Bạn không cần làm gì, mình đang xử lý." : "Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.";
    return { body: `Chào ${username}, ngày ${day} bạn gặp lỗi ${label === null ? "" : `"${label}" `}ở ${place(row.tool)}. Đây không phải lỗi của bạn. ${next}`, ...about(row) };
  }
  const app = data.errors.filter((e) => e.kind === "system" || e.kind === "web");
  if (app.length === 0) return null;
  const { tool } = mostFrequent(app, (e) => e.tool).row;
  // Tin chỉ nêu tool: ghi theo mã nhiều lần nhất ở tool đó.
  const { row } = mostFrequent(app.filter((e) => e.tool === tool), (e) => e.code);
  return { body: `Chào ${username}, ngày ${day} bạn gặp lỗi ở ${place(tool)}. Đây là lỗi của app, không phải do bạn, mình đang nhờ sửa. Bạn thử tải lại trang giúp mình nhé.`, ...about(row) };
}
