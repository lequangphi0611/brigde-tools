/** Tin gợi ý (225 AC-13, mục UI "Tin gợi ý"). Luôn ghi ngày vì người nhận có thể đọc muộn. */
import type { OutageDto, PersonErrorDto, PersonErrorsDto, Service } from "./api.ts";
import { codeLabel } from "./code-labels.ts";
import { errorsCopy } from "./errors-copy.ts";
import { joinNames, KEY_REJECTED, type ToolName } from "./errors-logic.ts";
import { dayMonth, timeOf, vnDay } from "./time-text.ts";

const SERVICE_TOOL: Readonly<Record<Exclude<Service, "ai">, string>> = { github: "Issue Translator", jira: "Worklog Assistant", slack: "Slack Catchup" };
const KEY_PROBLEMS = new Set([KEY_REJECTED, "ai_failed:rate_limited"]);
const TOKEN_LABEL = codeLabel("jira_check_failed:unauthorized", "input");

/**
 * Tin cho một hệ ngoài. `outages` là các đợt của hệ đó, gần nhất trước (không rỗng); `aiTools` là tên tool đã gặp lỗi AI.
 * Còn đợt đang diễn ra thì nói về đợt đó.
 */
export function outageMessage(service: Service, outages: readonly OutageDto[], today: string, aiTools: readonly string[]): string {
  const name = errorsCopy.services[service];
  const tool = service === "ai" ? joinNames(aiTools) || "Bridge Tools" : SERVICE_TOOL[service];
  const ongoing = outages.find((o) => o.ongoing);
  if (ongoing === undefined) {
    const after = `nên có thể bạn đã gặp lỗi ở ${tool}. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.`;
    if (outages.length > 1) return `Chào bạn, hôm nay ${dayMonth(today)} ${name} lỗi vài lần ${after}`;
    const { from, to } = outages[0]!;
    const [fromDay, toDay] = [dayMonth(vnDay(from)), dayMonth(vnDay(to))];
    const span = fromDay === toDay ? `từ ${timeOf(from)} tới ${timeOf(to)} ngày ${toDay}` : `từ ${timeOf(from)} ngày ${fromDay} tới ${timeOf(to)} ngày ${toDay}`;
    return `Chào bạn, ${span} ${name} bị lỗi ${after}`;
  }
  const since = `từ ${timeOf(ongoing.from)} ngày ${dayMonth(vnDay(ongoing.from))}`;
  const code = service === "ai" ? ongoing.codes[0]?.code : undefined;
  if (code !== undefined && KEY_PROBLEMS.has(code)) {
    return `Chào bạn, phần AI của Bridge Tools đang trục trặc ${since} vì key AI chung có vấn đề. Bạn không cần làm gì, mình đang xử lý. Trong lúc chờ, bạn vẫn dùng được các phần không cần AI.`;
  }
  if (code === "ai_failed:timeout") {
    return `Chào bạn, AI đang trả lời chậm ${since} nên phần dịch và soạn nháp có thể báo lỗi. Đây không phải lỗi của bạn. Bạn chờ vài phút rồi thử lại nhé.`;
  }
  const advice = service === "jira" ? "Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm." : "Đây không phải lỗi của bạn.";
  return `Chào bạn, ${name} đang lỗi ${since} nên ${tool} có thể báo lỗi. ${advice} Lát nữa bạn thử lại nhé.`;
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

/** Tin cho riêng một người: lỗi riêng, rồi sự cố, rồi lỗi của app. `null`: không có câu nào hợp (chỉ lỗi hệ ngoài lẻ tẻ). */
export function personMessage(data: PersonErrorsDto, toolName: ToolName): string | null {
  const { username } = data.person;
  const day = dayMonth(data.today);
  const own = data.errors.filter((e) => e.kind === "input" && e.outage === null);
  if (own.length > 0) {
    const { row, count } = mostFrequent(own, (e) => `${e.tool} ${e.code}`);
    const label = codeLabel(row.code, row.kind);
    const token = label === TOKEN_LABEL || row.code === "needs_reentry" ? "Nếu Jira không nhận token, bạn tạo token mới rồi dán lại ở trang Kết nối Jira. " : "";
    return `Chào ${username}, mình thấy ngày ${day} bạn gặp lỗi ${label === null ? "" : `"${label}" `}${count} lần ở ${toolName(row.tool)}. Bạn có đang vướng không? ${token}Nhắn mình qua chat nếu cần giúp nhé.`;
  }
  const during = data.errors.filter((e) => e.outage !== null);
  if (during.length > 0) {
    const service = mostFrequent(during, (e) => e.outage!).row.outage!;
    const outages = data.outages.filter((o) => o.service === service);
    if (outages.length > 0) return outageMessage(service, outages, data.today, [...new Set(during.filter((e) => e.outage === service).map((e) => toolName(e.tool)))]);
  }
  const app = data.errors.filter((e) => e.kind === "system" || e.kind === "web");
  if (app.length === 0) return null;
  const { tool } = mostFrequent(app, (e) => e.tool).row;
  return `Chào ${username}, ngày ${day} bạn gặp lỗi ở ${tool === "app" ? "Bridge Tools" : toolName(tool)}. Đây là lỗi của app, không phải do bạn, mình đang nhờ sửa. Bạn thử tải lại trang giúp mình nhé.`;
}
